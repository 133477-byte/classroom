import './style.css';
import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';

// Configure PDF.js worker - use local worker file
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

declare global {
  interface Window {
    electronAPI: {
      selectFile: () => Promise<string | null>;
      readPDF: (filePath: string) => Promise<{ success: boolean; data?: number[]; error?: string }>;
      readPPTX: (filePath: string) => Promise<{ success: boolean; data?: number[]; error?: string }>;
    };
  }
}

class ClassroomOS {
  private currentPage = 1;
  private totalPages = 0;
  private isDrawing = false;
  private drawMode = false;
  private drawings: Array<{ x: number; y: number; isDrawing: boolean }> = [];
  private undoStack: Array<Array<{ x: number; y: number; isDrawing: boolean }>> = [];
  private redoStack: Array<Array<{ x: number; y: number; isDrawing: boolean }>> = [];
  private pdfDoc: any = null;
  private pptxSlides: string[] = [];
  private fileType: 'pdf' | 'pptx' | null = null;

  constructor() {
    this.setupUI();
    this.setupCanvas();
    this.setupKeyboardShortcuts();
  }

  private setupUI() {
    const app = document.querySelector<HTMLDivElement>('#app')!;
    
    app.innerHTML = `
      <div class="lecture-container">
        <header class="toolbar">
          <h1>ClassroomOS</h1>
          <div class="controls">
            <button id="load-file" class="btn">Load File</button>
            <button id="prev-page" class="btn" disabled>Previous</button>
            <span id="page-info">Page 0 of 0</span>
            <button id="next-page" class="btn" disabled>Next</button>
            <button id="draw-toggle" class="btn">Draw Mode: OFF</button>
            <button id="clear-drawing" class="btn">Clear Drawing</button>
          </div>
        </header>
        
        <main class="content">
          <div class="canvas-container">
            <canvas id="pdf-canvas"></canvas>
            <canvas id="draw-canvas"></canvas>
          </div>
          <div id="file-info" class="file-info">
            <p>No file loaded. Click "Load File" to begin.</p>
          </div>
        </main>
      </div>
    `;

    this.attachEventListeners();
  }

  private attachEventListeners() {
    document.getElementById('load-file')!.addEventListener('click', () => this.loadFile());
    document.getElementById('prev-page')!.addEventListener('click', () => this.prevPage());
    document.getElementById('next-page')!.addEventListener('click', () => this.nextPage());
    document.getElementById('draw-toggle')!.addEventListener('click', () => this.toggleDrawMode());
    document.getElementById('clear-drawing')!.addEventListener('click', () => this.clearDrawing());
  }

  private setupCanvas() {
    const pdfCanvas = document.getElementById('pdf-canvas') as HTMLCanvasElement;
    const drawCanvas = document.getElementById('draw-canvas') as HTMLCanvasElement;
    const drawCtx = drawCanvas.getContext('2d')!;
    
    // Set canvas dimensions to match display size
    pdfCanvas.width = 800;
    pdfCanvas.height = 600;
    drawCanvas.width = 800;
    drawCanvas.height = 600;
    
    drawCanvas.addEventListener('mousedown', (e) => {
      if (!this.drawMode) return;
      // Save state BEFORE starting to draw
      this.saveDrawingState();
      this.isDrawing = true;
      const rect = drawCanvas.getBoundingClientRect();
      const scaleX = drawCanvas.width / rect.width;
      const scaleY = drawCanvas.height / rect.height;
      const x = (e.clientX - rect.left) * scaleX;
      const y = (e.clientY - rect.top) * scaleY;
      this.drawings.push({ x, y, isDrawing: true });
    });

    drawCanvas.addEventListener('mousemove', (e) => {
      if (!this.isDrawing || !this.drawMode) return;
      const rect = drawCanvas.getBoundingClientRect();
      const scaleX = drawCanvas.width / rect.width;
      const scaleY = drawCanvas.height / rect.height;
      const x = (e.clientX - rect.left) * scaleX;
      const y = (e.clientY - rect.top) * scaleY;
      
      const lastPoint = this.drawings[this.drawings.length - 1];
      drawCtx.beginPath();
      drawCtx.moveTo(lastPoint.x, lastPoint.y);
      drawCtx.lineTo(x, y);
      drawCtx.strokeStyle = '#ff0000';
      drawCtx.lineWidth = 3;
      drawCtx.lineCap = 'round';
      drawCtx.stroke();
      
      this.drawings.push({ x, y, isDrawing: true });
    });

    drawCanvas.addEventListener('mouseup', () => {
      if (this.isDrawing) {
        this.isDrawing = false;
        this.drawings.push({ x: 0, y: 0, isDrawing: false });
      }
    });

    drawCanvas.addEventListener('mouseleave', () => {
      if (this.isDrawing) {
        this.isDrawing = false;
        this.drawings.push({ x: 0, y: 0, isDrawing: false });
        // Don't save state here - it will be saved by mouseup event
      }
    });
  }

  private async loadFile() {
    if (window.electronAPI) {
      const filePath = await window.electronAPI.selectFile();
      if (filePath) {
        const lowerPath = filePath.toLowerCase();
        if (lowerPath.endsWith('.pdf')) {
          await this.loadPDF(filePath);
        } else if (lowerPath.endsWith('.pptx') || lowerPath.endsWith('.ppt')) {
          await this.loadPPTX(filePath);
        } else {
          this.showFileInfo(filePath);
        }
      }
    } else {
      alert('Electron API not available. Running in browser mode.');
    }
  }

  private async loadPDF(filePath: string) {
    try {
      const fileInfo = document.getElementById('file-info')!;
      fileInfo.innerHTML = '<p>Loading PDF...</p>';
      
      // Read PDF file from disk
      const result = await window.electronAPI.readPDF(filePath);
      if (!result.success || !result.data) {
        throw new Error(result.error || 'Failed to read PDF file');
      }
      
      // Load PDF document
      const uint8Array = new Uint8Array(result.data);
      const loadingTask = pdfjsLib.getDocument({ data: uint8Array });
      this.pdfDoc = await loadingTask.promise;
      this.fileType = 'pdf';
      this.totalPages = this.pdfDoc.numPages;
      this.currentPage = 1;
      
      // Hide file info and show canvas
      fileInfo.style.display = 'none';
      const canvasContainer = document.querySelector('.canvas-container') as HTMLElement;
      canvasContainer.style.display = 'block';
      
      // Render first page
      await this.renderPage();
      this.updatePageInfo();
      
    } catch (error) {
      console.error('Error loading PDF:', error);
      const fileInfo = document.getElementById('file-info')!;
      fileInfo.innerHTML = `<p style="color: #ff4444;">Error loading PDF: ${error}</p>`;
    }
  }

  private async loadPPTX(filePath: string) {
    try {
      const fileInfo = document.getElementById('file-info')!;
      fileInfo.innerHTML = '<p>Loading PowerPoint...</p>';
      
      if (filePath.toLowerCase().endsWith('.ppt')) {
        throw new Error('Old PPT format is not supported. Please use PPTX format or convert to PDF.');
      }
      
      // Read PPTX file from disk
      const result = await window.electronAPI.readPPTX(filePath);
      if (!result.success || !result.data) {
        throw new Error(result.error || 'Failed to read PPTX file');
      }
      
      // Parse PPTX (it's a ZIP file)
      const uint8Array = new Uint8Array(result.data);
      const zip = await JSZip.loadAsync(uint8Array);
      
      // Extract slide images and relationships
      this.pptxSlides = [];
      const slideFiles: string[] = [];
      
      // Get slide files in order
      zip.forEach((relativePath, file) => {
        if (relativePath.startsWith('ppt/slides/slide') && relativePath.endsWith('.xml')) {
          slideFiles.push(relativePath);
        }
      });
      
      // Sort slides by number
      slideFiles.sort((a, b) => {
        const numA = parseInt(a.match(/slide(\d+)\.xml/)?.[1] || '0');
        const numB = parseInt(b.match(/slide(\d+)\.xml/)?.[1] || '0');
        return numA - numB;
      });
      
      // Extract images from media folder
      const mediaFiles: { [key: string]: string } = {};
      const mediaPromises: Promise<void>[] = [];
      
      zip.forEach((relativePath, file) => {
        if (relativePath.startsWith('ppt/media/')) {
          const promise = file.async('base64').then((base64) => {
            const ext = relativePath.split('.').pop()?.toLowerCase();
            let mimeType = 'image/png';
            if (ext === 'jpg' || ext === 'jpeg') mimeType = 'image/jpeg';
            else if (ext === 'gif') mimeType = 'image/gif';
            else if (ext === 'svg') mimeType = 'image/svg+xml';
            
            const imageName = relativePath.split('/').pop() || '';
            mediaFiles[imageName] = `data:${mimeType};base64,${base64}`;
          });
          mediaPromises.push(promise);
        }
      });
      
      await Promise.all(mediaPromises);
      
      // For each slide, try to find associated images
      // This is a simplified approach - we'll use slide backgrounds or the first image
      for (let i = 0; i < slideFiles.length; i++) {
        const slideXml = await zip.file(slideFiles[i])?.async('text');
        if (slideXml) {
          // Try to find image references in the slide XML
          const imageMatches = slideXml.match(/r:embed="(rId\d+)"/g);
          
          if (imageMatches && imageMatches.length > 0) {
            // Get the relationship file for this slide
            const slideNum = slideFiles[i].match(/slide(\d+)\.xml/)?.[1];
            const relsFile = `ppt/slides/_rels/slide${slideNum}.xml.rels`;
            const relsXml = await zip.file(relsFile)?.async('text');
            
            if (relsXml) {
              // Find the image path from relationships
              const firstRid = imageMatches[0].match(/rId(\d+)/)?.[0];
              const targetMatch = relsXml.match(new RegExp(`Id="${firstRid}"[^>]*Target="([^"]+)"`));
              
              if (targetMatch) {
                const imagePath = targetMatch[1].replace('../', '');
                const imageName = imagePath.split('/').pop() || '';
                
                if (mediaFiles[imageName]) {
                  this.pptxSlides.push(mediaFiles[imageName]);
                  continue;
                }
              }
            }
          }
        }
        
        // If no image found, use a placeholder or the first available image
        const firstImage = Object.values(mediaFiles)[i % Object.keys(mediaFiles).length];
        if (firstImage) {
          this.pptxSlides.push(firstImage);
        } else {
          // Create a placeholder slide
          this.pptxSlides.push('');
        }
      }
      
      if (this.pptxSlides.length === 0) {
        throw new Error('No slides found in PPTX file. The presentation may be empty or use an unsupported format.');
      }
      
      this.fileType = 'pptx';
      this.totalPages = this.pptxSlides.length;
      this.currentPage = 1;
      
      // Hide file info and show canvas
      fileInfo.style.display = 'none';
      const canvasContainer = document.querySelector('.canvas-container') as HTMLElement;
      canvasContainer.style.display = 'block';
      
      // Render first slide
      await this.renderPage();
      this.updatePageInfo();
      
    } catch (error) {
      console.error('Error loading PPTX:', error);
      const fileInfo = document.getElementById('file-info')!;
      fileInfo.innerHTML = `<p style="color: #ff4444;">Error loading PowerPoint: ${error}</p>`;
    }
  }

  private showFileInfo(filePath: string) {
    const fileInfo = document.getElementById('file-info')!;
    fileInfo.style.display = 'block';
    const canvasContainer = document.querySelector('.canvas-container') as HTMLElement;
    canvasContainer.style.display = 'none';
    
    if (filePath.toLowerCase().endsWith('.ppt')) {
      fileInfo.innerHTML = `
        <p><strong>Old PowerPoint format (.ppt) is not supported</strong></p>
        <p>Please use .pptx format or export as PDF.</p>
        <p style="font-size: 0.9rem; color: #888; margin-top: 1rem;">Selected: ${filePath}</p>
      `;
    } else {
      fileInfo.innerHTML = `
        <p><strong>File loaded:</strong> ${filePath}</p>
        <p>Unsupported file format</p>
      `;
    }
  }

  private prevPage() {
    if (this.currentPage > 1) {
      this.currentPage--;
      this.renderPage();
      this.updatePageInfo();
    }
  }

  private nextPage() {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
      this.renderPage();
      this.updatePageInfo();
    }
  }

  private async renderPage() {
    const canvas = document.getElementById('pdf-canvas') as HTMLCanvasElement;
    const context = canvas.getContext('2d')!;
    const drawCanvas = document.getElementById('draw-canvas') as HTMLCanvasElement;
    
    try {
      if (this.fileType === 'pdf' && this.pdfDoc) {
        // Render PDF page
        const page = await this.pdfDoc.getPage(this.currentPage);
        
        // Calculate scale to fit canvas
        const viewport = page.getViewport({ scale: 1 });
        const scale = Math.min(800 / viewport.width, 600 / viewport.height);
        const scaledViewport = page.getViewport({ scale });
        
        // Set canvas dimensions
        canvas.width = scaledViewport.width;
        canvas.height = scaledViewport.height;
        drawCanvas.width = scaledViewport.width;
        drawCanvas.height = scaledViewport.height;
        
        // Render PDF page
        const renderContext = {
          canvasContext: context,
          viewport: scaledViewport
        };
        
        await page.render(renderContext).promise;
        
      } else if (this.fileType === 'pptx' && this.pptxSlides.length > 0) {
        // Render PPTX slide
        const slideImage = this.pptxSlides[this.currentPage - 1];
        
        if (slideImage) {
          const img = new Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => {
              // Calculate scale to fit canvas while maintaining aspect ratio
              const scale = Math.min(800 / img.width, 600 / img.height);
              const scaledWidth = img.width * scale;
              const scaledHeight = img.height * scale;
              
              // Set canvas dimensions
              canvas.width = scaledWidth;
              canvas.height = scaledHeight;
              drawCanvas.width = scaledWidth;
              drawCanvas.height = scaledHeight;
              
              // Clear and draw image
              context.clearRect(0, 0, canvas.width, canvas.height);
              context.fillStyle = '#ffffff';
              context.fillRect(0, 0, canvas.width, canvas.height);
              context.drawImage(img, 0, 0, scaledWidth, scaledHeight);
              
              resolve();
            };
            img.onerror = reject;
            img.src = slideImage;
          });
        } else {
          // Render placeholder for slides without images
          canvas.width = 800;
          canvas.height = 600;
          drawCanvas.width = 800;
          drawCanvas.height = 600;
          
          context.fillStyle = '#f0f0f0';
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.fillStyle = '#666';
          context.font = '24px Arial';
          context.textAlign = 'center';
          context.fillText(`Slide ${this.currentPage}`, canvas.width / 2, canvas.height / 2);
          context.font = '16px Arial';
          context.fillText('(Content extraction not available)', canvas.width / 2, canvas.height / 2 + 40);
        }
      }
      
      // Clear drawing when changing pages
      this.clearDrawing();
      
    } catch (error) {
      console.error('Error rendering page:', error);
      alert('Error rendering page');
    }
  }

  private updatePageInfo() {
    const pageInfo = document.getElementById('page-info')!;
    pageInfo.textContent = `Page ${this.currentPage} of ${this.totalPages}`;
    
    const prevBtn = document.getElementById('prev-page') as HTMLButtonElement;
    const nextBtn = document.getElementById('next-page') as HTMLButtonElement;
    
    prevBtn.disabled = this.currentPage <= 1;
    nextBtn.disabled = this.currentPage >= this.totalPages;
  }

  private toggleDrawMode() {
    this.drawMode = !this.drawMode;
    const btn = document.getElementById('draw-toggle')!;
    btn.textContent = `Draw Mode: ${this.drawMode ? 'ON' : 'OFF'}`;
    btn.classList.toggle('active', this.drawMode);
    
    const drawCanvas = document.getElementById('draw-canvas') as HTMLCanvasElement;
    drawCanvas.style.pointerEvents = this.drawMode ? 'auto' : 'none';
  }

  private clearDrawing() {
    this.saveDrawingState();
    const drawCanvas = document.getElementById('draw-canvas') as HTMLCanvasElement;
    const drawCtx = drawCanvas.getContext('2d')!;
    drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
    this.drawings = [];
    this.saveDrawingState();
  }

  private saveDrawingState() {
    // Save current state to undo stack
    this.undoStack.push(JSON.parse(JSON.stringify(this.drawings)));
    // Clear redo stack when new action is performed
    this.redoStack = [];
  }

  private undo() {
    if (this.undoStack.length === 0) return;
    
    // Save current state to redo stack
    this.redoStack.push(JSON.parse(JSON.stringify(this.drawings)));
    
    // Restore previous state
    const previousState = this.undoStack.pop()!;
    this.drawings = JSON.parse(JSON.stringify(previousState));
    
    // Redraw
    this.redrawCanvas();
  }

  private redo() {
    if (this.redoStack.length === 0) return;
    
    // Save current state to undo stack
    this.undoStack.push(JSON.parse(JSON.stringify(this.drawings)));
    
    // Restore next state
    const nextState = this.redoStack.pop()!;
    this.drawings = JSON.parse(JSON.stringify(nextState));
    
    // Redraw
    this.redrawCanvas();
  }

  private redrawCanvas() {
    const drawCanvas = document.getElementById('draw-canvas') as HTMLCanvasElement;
    const drawCtx = drawCanvas.getContext('2d')!;
    
    // Clear canvas
    drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
    
    // Redraw all strokes
    drawCtx.strokeStyle = '#ff0000';
    drawCtx.lineWidth = 3;
    drawCtx.lineCap = 'round';
    
    for (let i = 0; i < this.drawings.length; i++) {
      const point = this.drawings[i];
      
      if (point.isDrawing) {
        if (i === 0 || !this.drawings[i - 1].isDrawing) {
          drawCtx.beginPath();
          drawCtx.moveTo(point.x, point.y);
        } else {
          drawCtx.lineTo(point.x, point.y);
          drawCtx.stroke();
        }
      }
    }
  }

  private setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      // Ctrl+Z or Cmd+Z for undo
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        this.undo();
      }
      // Ctrl+Y or Cmd+Shift+Z for redo
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
        e.preventDefault();
        this.redo();
      }
    });
  }
}

// Initialize the app
new ClassroomOS();
