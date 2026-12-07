interface OptimizeOptions {
  width?: number;
  height?: number;
  quality?: number;
  format?: 'webp' | 'auto';
}

export function getOptimizedImageUrl(
  url?: string | null,
  options: OptimizeOptions = {}
): string {
  if (!url || typeof url !== 'string' || url.trim() === '') {
    return '';
  }

  const cleanUrl = url.trim();

  if (cleanUrl.startsWith('data:image/')) {
    if (cleanUrl.length > 50000) {
      return 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=600&q=75';
    }
    return cleanUrl;
  }

  const width = options.width || 600;
  const quality = options.quality || 75;

  if (cleanUrl.includes('images.unsplash.com')) {
    try {
      const parsed = new URL(cleanUrl);
      parsed.searchParams.set('auto', 'format');
      parsed.searchParams.set('fit', 'crop');
      parsed.searchParams.set('q', String(quality));
      parsed.searchParams.set('w', String(width));
      if (options.height) {
        parsed.searchParams.set('h', String(options.height));
      }
      return parsed.toString();
    } catch {
      return cleanUrl;
    }
  }

  // 3. Supabase Storage Image Transformation (renders WebP on the fly)
  // Supabase Image Transformations (/render/image/) is not enabled on this project.
  // Route storage object URLs through the first-party /api/eb proxy so Supabase hostnames stay hidden.
  if (cleanUrl.includes('.supabase.co/storage/v1/render/image/public/')) {
    const objectPath = cleanUrl
      .split('/storage/v1/render/image/public/')[1]
      ?.split('?')[0];
    return objectPath ? `/api/eb/storage/v1/object/public/${objectPath}` : cleanUrl;
  }

  if (cleanUrl.includes('.supabase.co/storage/v1/object/public/')) {
    const objectPath = cleanUrl.split('/storage/v1/object/public/')[1];
    return objectPath ? `/api/eb/storage/v1/object/public/${objectPath}` : cleanUrl;
  }

  if (cleanUrl.includes('media.allure.com')) {
    return cleanUrl.replace(/w_\d+/, `w_${Math.min(width, 1000)}`);
  }

  return cleanUrl;
}

export async function compressImageForUpload(
  file: File,
  maxWidth = 1200,
  quality = 0.82
): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') {
    return file;
  }

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetWidth = Math.round(img.width * scale);
        const targetHeight = Math.round(img.height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        canvas.toBlob(
          (blob) => {
            if (blob && blob.size < file.size) {
              const compressed = new File([blob], file.name.replace(/\.[^.]+$/, '.webp'), {
                type: 'image/webp'
              });
              resolve(compressed);
            } else {
              resolve(file);
            }
          },
          'image/webp',
          quality
        );
      };
      img.onerror = () => resolve(file);
      img.src = e.target?.result as string;
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
}
