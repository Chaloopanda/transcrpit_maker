<div align="center">
  <h1>🎙️ Transcript Maker</h1>
  <p><strong>Blazing-Fast, Local-First AI Video Transcription</strong></p>
</div>

<br />

Transcript Maker is a lightweight, local-first web application that allows you to drag and drop video files and instantly generate highly accurate transcripts. Powered by **[faster-whisper](https://github.com/SYSTRAN/faster-whisper)** and running completely on your own hardware, it ensures zero cloud fees, absolute privacy, and maximum performance—especially if you have a dedicated GPU.

## ✨ Features

- **⚡ Blazing Fast inference:** Uses CTranslate2 under the hood for transcription up to 4x faster than standard OpenAI Whisper.
- **🔒 100% Local & Private:** Your videos and audio never leave your machine. No APIs, no subscriptions.
- **🎮 GPU Accelerated:** Automatically detects NVIDIA GPUs (CUDA) for high-speed float16 inference, and gracefully falls back to CPU (int8) if a GPU isn't available.
- **🖱️ Drag-and-Drop UI:** A beautiful, modern web interface that makes processing videos as simple as dropping a file.
- **⚙️ Automated Setup:** Just double-click `start.bat` on Windows and the app installs dependencies, checks for prerequisites, and spins up the server for you.
- **📝 Multiple Export Formats:** Generates industry-standard subtitle formats (SRT/VTT) and raw text ready for your editing workflow.

## 🛠️ Prerequisites

Before you start, ensure your system has the following installed:

1. **Python 3.8+** (Make sure to check "Add Python to PATH" during installation)
2. **FFmpeg** 
   - You can install it on Windows via winget:
     ```powershell
     winget install ffmpeg
     ```

## 🚀 Quick Start (Windows)

1. **Clone the repository:**
   ```powershell
   git clone https://github.com/Chaloopanda/transcrpit_maker.git
   cd transcrpit_maker
   ```

2. **Run the App:**
   Simply double-click the `start.bat` file in your File Explorer, or run it from the command line:
   ```powershell
   .\start.bat
   ```

   *On the first run, the script will automatically create your environment, download the required PyTorch and Whisper models, and set everything up. This may take a few minutes depending on your internet connection.*

3. **Open the App:**
   The batch script will automatically open your default browser to `http://localhost:5000`. Drag in a video, and let the AI do the rest!

## 🧠 Under the Hood

- **Backend:** Python + Flask
- **AI Engine:** `faster-whisper` (CTranslate2) targeting the `small` model for the perfect balance of speed and accuracy.
- **Media Processing:** `ffmpeg-python` for rapid extraction of `16kHz` mono audio streams required by Whisper.
- **Concurrency:** Thread-safe transcription job queueing preventing out-of-memory errors on concurrent uploads.

## 🤝 Contributing

Contributions, issues, and feature requests are welcome! Feel free to check the [issues page](https://github.com/Chaloopanda/transcrpit_maker/issues).

---
<div align="center">
  <i>Built for developers and creators who need fast, offline transcripts.</i>
</div>
