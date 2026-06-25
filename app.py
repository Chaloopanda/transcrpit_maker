import os
import uuid
import threading
import tempfile
import json
import sys
import subprocess
from flask import Flask, request, jsonify, render_template, send_file

app = Flask(__name__)

# ── Config ────────────────────────────────────────────────────────────────────
UPLOAD_FOLDER = os.path.join(tempfile.gettempdir(), 'transcript_maker_uploads')
MODEL_SIZE = "small"          # tiny | base | small | medium | large
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

# ── Global state ─────────────────────────────────────────────────────────────
whisper_model = None
model_status  = {"state": "not_loaded", "device": None}
jobs          = {}            # job_id → dict
whisper_lock  = threading.Lock()

# ── Helpers ───────────────────────────────────────────────────────────────────
def check_ffmpeg():
    try:
        subprocess.run(["ffmpeg", "-version"], capture_output=True, check=True)
        return True
    except (FileNotFoundError, subprocess.CalledProcessError):
        return False

def format_time_srt(seconds):
    h  = int(seconds // 3600)
    m  = int((seconds % 3600) // 60)
    s  = int(seconds % 60)
    ms = int((seconds % 1) * 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

def format_time_vtt(seconds):
    h  = int(seconds // 3600)
    m  = int((seconds % 3600) // 60)
    s  = int(seconds % 60)
    ms = int((seconds % 1) * 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"

def load_model_background():
    global whisper_model, model_status
    try:
        import torch
        from faster_whisper import WhisperModel

        device = "cuda" if torch.cuda.is_available() else "cpu"
        compute_type = "float16" if device == "cuda" else "int8"
        model_status = {"state": "loading", "device": device}
        print(f"\n[Whisper] Loading '{MODEL_SIZE}' model on {device.upper()} using faster-whisper...", flush=True)

        whisper_model = WhisperModel(MODEL_SIZE, device=device, compute_type=compute_type)

        model_status = {"state": "ready", "device": device}
        print(f"[Whisper] Model ready on {device.upper()} - OK\n", flush=True)

    except Exception as e:
        model_status = {"state": "error", "device": None, "error": str(e)}
        print(f"[Whisper] ERROR loading model: {e}", flush=True)

def process_video(job_id, video_path):
    import ffmpeg as ffmpeg_lib

    try:
        # ── Step 1: Extract audio ─────────────────────────────────────────────
        jobs[job_id].update({"status": "extracting_audio", "progress": 15})
        audio_path = video_path + "_audio.wav"

        (
            ffmpeg_lib
            .input(video_path)
            .output(audio_path, ar=16000, ac=1, acodec="pcm_s16le")
            .overwrite_output()
            .run(quiet=True)
        )

        # ── Step 2: Transcribe ────────────────────────────────────────────────
        jobs[job_id].update({"status": "transcribing", "progress": 35})

        # Wait for model to be ready (max 120s)
        import time
        for _ in range(240):
            if model_status["state"] == "ready":
                break
            if model_status["state"] == "error":
                raise RuntimeError(f"Model failed to load: {model_status.get('error')}")
            time.sleep(0.5)
        else:
            raise RuntimeError("Model took too long to load.")

        with whisper_lock:
            segments_gen, info = whisper_model.transcribe(
                audio_path, 
                beam_size=5,
                condition_on_previous_text=False
            )
            
            # ── Step 3: Parse segments ────────────────────────────────────────────
            jobs[job_id].update({"status": "parsing", "progress": 90})

            segments = []
            for idx, seg in enumerate(segments_gen):
                segments.append({
                    "id":    idx,
                    "start": round(seg.start, 3),
                    "end":   round(seg.end,   3),
                    "text":  seg.text.strip(),
                })

        full_text = " ".join([s["text"] for s in segments]).strip()

        jobs[job_id].update({
            "status":    "done",
            "progress":  100,
            "segments":  segments,
            "full_text": full_text,
            "language":  info.language,
            "device":    model_status.get("device", "cpu"),
        })

        # Cleanup temp files
        try:
            os.remove(audio_path)
            os.remove(video_path)
        except Exception:
            pass

    except Exception as e:
        import traceback
        traceback.print_exc()
        jobs[job_id].update({"status": "error", "error": str(e), "progress": 0})
        print(f"[Job {job_id}] ERROR: {e}", flush=True)

# ── Routes ────────────────────────────────────────────────────────────────────
@app.route("/")
def index():
    return render_template("index.html")

@app.route("/model_status")
def get_model_status():
    return jsonify(model_status)

@app.route("/upload", methods=["POST"])
def upload():
    if "video" not in request.files:
        return jsonify({"error": "No video file provided"}), 400

    f = request.files["video"]
    if not f.filename:
        return jsonify({"error": "No file selected"}), 400

    allowed = {".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v", ".flv", ".wmv"}
    ext = os.path.splitext(f.filename)[1].lower()
    if ext not in allowed:
        return jsonify({"error": f"Unsupported format: {ext}. Use MP4, MOV, AVI, MKV, or WebM."}), 400

    job_id     = str(uuid.uuid4())
    video_path = os.path.join(UPLOAD_FOLDER, f"{job_id}{ext}").replace("\\", "/")
    f.save(video_path)

    jobs[job_id] = {
        "status":   "queued",
        "progress": 5,
        "filename": f.filename,
    }

    thread = threading.Thread(target=process_video, args=(job_id, video_path), daemon=True)
    thread.start()

    return jsonify({"job_id": job_id, "filename": f.filename})

@app.route("/status/<job_id>")
def job_status(job_id):
    if job_id not in jobs:
        return jsonify({"error": "Job not found"}), 404

    job      = jobs[job_id]
    response = {
        "status":   job["status"],
        "progress": job.get("progress", 0),
        "filename": job.get("filename", ""),
    }

    if job["status"] == "done":
        response["segments"]  = job.get("segments", [])
        response["full_text"] = job.get("full_text", "")
        response["language"]  = job.get("language", "")
        response["device"]    = job.get("device", "cpu")

    elif job["status"] == "error":
        response["error"] = job.get("error", "Unknown error")

    return jsonify(response)

@app.route("/download/<job_id>/<fmt>")
def download(job_id, fmt):
    if job_id not in jobs or jobs[job_id]["status"] != "done":
        return jsonify({"error": "Job not ready"}), 404

    job      = jobs[job_id]
    segments = job["segments"]
    stem     = os.path.splitext(job["filename"])[0]

    if fmt == "txt":
        content = "\n".join(s["text"] for s in segments)
        tmp = tempfile.NamedTemporaryFile(mode="w", suffix=".txt", delete=False, encoding="utf-8")
        tmp.write(content); tmp.close()
        return send_file(tmp.name, as_attachment=True, download_name=f"{stem}.txt", mimetype="text/plain")

    elif fmt == "srt":
        lines = []
        for i, s in enumerate(segments, 1):
            lines.append(f"{i}\n{format_time_srt(s['start'])} --> {format_time_srt(s['end'])}\n{s['text']}\n")
        content = "\n".join(lines)
        tmp = tempfile.NamedTemporaryFile(mode="w", suffix=".srt", delete=False, encoding="utf-8")
        tmp.write(content); tmp.close()
        return send_file(tmp.name, as_attachment=True, download_name=f"{stem}.srt", mimetype="text/plain")

    elif fmt == "vtt":
        lines = ["WEBVTT\n"]
        for s in segments:
            lines.append(f"{format_time_vtt(s['start'])} --> {format_time_vtt(s['end'])}\n{s['text']}\n")
        content = "\n".join(lines)
        tmp = tempfile.NamedTemporaryFile(mode="w", suffix=".vtt", delete=False, encoding="utf-8")
        tmp.write(content); tmp.close()
        return send_file(tmp.name, as_attachment=True, download_name=f"{stem}.vtt", mimetype="text/vtt")

    return jsonify({"error": "Invalid format. Use txt, srt, or vtt"}), 400

@app.route("/delete/<job_id>", methods=["DELETE"])
def delete_job(job_id):
    if job_id in jobs:
        del jobs[job_id]
        return jsonify({"success": True})
    return jsonify({"error": "Job not found"}), 404

# ── Boot ──────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    if not check_ffmpeg():
        print("\n" + "="*60)
        print("  ERROR: ffmpeg not found!")
        print("  Install it with:  winget install ffmpeg")
        print("  Then restart this app.")
        print("="*60 + "\n")
        sys.exit(1)

    # Load model in background so the server starts immediately
    threading.Thread(target=load_model_background, daemon=True).start()

    print("\n" + "="*60)
    print("  Transcript Maker")
    print(f"  Model : Whisper {MODEL_SIZE.upper()}")
    print("  Open  : http://localhost:5000")
    print("="*60 + "\n")

    app.run(debug=False, host="0.0.0.0", port=5000)
