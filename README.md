# ClassroomOS

A desktop application built with Vite + Electron for delivering lectures and demos with PDF/PowerPoint presentations and whiteboard capabilities.

## Features

- **File Loading**: Load PDF and PowerPoint files for presentation
- **Navigation**: Next/Previous page navigation controls
- **Whiteboard**: Draw and annotate directly on slides
- **Clear Drawing**: Clear whiteboard annotations
- **Desktop App**: Cross-platform Electron application

## Prerequisites

- Node.js (v16 or higher)
- npm or yarn

## Installation

1. Clone this repository:
   ```bash
   git clone <your-repo-url>
   cd ClassroomOS
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

## Development

Run the application in development mode:

```bash
npm run dev
```

This will start the Vite dev server and launch the Electron app with hot-reload enabled.

## Building

Build the application for production:

```bash
npm run build
```

This will:
1. Compile TypeScript
2. Build the Vite frontend
3. Package the Electron app

The installer will be created in the `release` folder.

## Usage

1. **Load File**: Click the "Load File" button to open a PDF or PowerPoint file
2. **Navigate**: Use "Previous" and "Next" buttons to move between pages
3. **Draw Mode**: Click "Draw Mode: OFF" to enable drawing on slides
4. **Clear Drawing**: Click "Clear Drawing" to remove all annotations

## Project Structure

```
ClassroomOS/
├── electron/           # Electron main and preload scripts
│   ├── main.ts        # Main process
│   ├── preload.ts     # Preload script
│   └── tsconfig.json  # TypeScript config for Electron
├── src/               # Frontend source
│   ├── main.ts        # Application logic
│   └── style.css      # Styles
├── dist/              # Built frontend files
├── dist-electron/     # Built Electron files
├── release/           # Packaged application
├── index.html         # HTML entry point
├── package.json       # Dependencies and scripts
├── tsconfig.json      # TypeScript config
└── vite.config.ts     # Vite configuration
```

## Technologies

- **Vite**: Fast frontend build tool
- **Electron**: Desktop application framework
- **TypeScript**: Type-safe JavaScript
- **PDF.js**: PDF rendering (ready for integration)
- **Fabric.js**: Canvas drawing library

## Future Enhancements

- Full PDF rendering with PDF.js
- PowerPoint file support
- More drawing tools (colors, shapes, eraser)
- Save/load annotations
- Presentation mode with timer
- Remote control support

## License

MIT

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.
