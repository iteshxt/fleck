/** Every tool of the site. The menu, the footer, the start page and the sitemap all read this list. */
export interface Tool {
  id: 'logo' | 'images' | 'background' | 'ai-upscaler';
  path: string;
  name: string;
  /** What it does, said to someone holding a file */
  action: string;
  text: string;
  /** The same in a few words, for the menu */
  hint: string;
}

export const TOOLS: readonly Tool[] = [
  { id: 'logo', path: '/logo-remover', name: 'Logo remover', action: 'Take the logo off', text: 'Removes the visible Gemini logo from pictures and videos, and clears hidden file data.', hint: 'Takes the Gemini logo off' },
  { id: 'images', path: '/images', name: 'Image tool', action: 'Resize and convert', text: 'Crop, upscale, change the format, or get under a file size like 200 KB.', hint: 'Crop, resize and convert' },
  { id: 'background', path: '/background-remover', name: 'Background remover', action: 'Remove the background', text: 'Cuts out what matters and leaves the rest clear. Green screens too, in pictures and videos.', hint: 'Cut-outs and green screens' },
  { id: 'ai-upscaler', path: '/ai-upscaler', name: 'AI upscaler', action: 'Upscale with AI', text: 'Makes small or blurry pictures up to 4 times larger, and draws the detail they are missing.', hint: 'Small pictures made large' },
];
export const toolById = (id: Tool['id']): Tool => TOOLS.find((t) => t.id === id)!;
