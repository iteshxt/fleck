/** Every tool of the site. The menu, the footer, the start page and the sitemap all read this list. */
export interface Tool {
  id: 'logo' | 'images' | 'background' | 'ai-upscaler' | 'video-upscaler';
  path: string;
  name: string;
  /** What it does, said to someone holding a file */
  action: string;
  text: string;
  ready: boolean;
}

export const TOOLS: readonly Tool[] = [
  { id: 'logo', path: '/logo-remover', name: 'Logo remover', action: 'Take the logo off', text: 'Removes the visible Gemini logo from pictures and videos, and clears hidden file data.', ready: true },
  { id: 'images', path: '/images', name: 'Image tool', action: 'Resize and convert', text: 'Crop, upscale, change the format, or get under a file size like 200 KB.', ready: true },
  { id: 'background', path: '/background-remover', name: 'Background remover', action: 'Remove the background', text: 'Cuts out what matters and leaves the rest clear. Green screens too, in pictures and videos.', ready: true },
  { id: 'ai-upscaler', path: '/ai-upscaler', name: 'AI upscaler', action: 'AI upscaling', text: 'Makes small pictures large and draws the detail they are missing.', ready: false },
  { id: 'video-upscaler', path: '/video-upscaler', name: 'Video upscaler', action: 'Upscale a video', text: 'Makes a video larger and sharper, frame by frame.', ready: false },
];
export const toolById = (id: Tool['id']): Tool => TOOLS.find((t) => t.id === id)!;
