import React, { useEffect, useState } from 'react';
import { Image, type ImageProps } from 'react-native';
import apiClient from '../services/api/client';

type Props = Omit<ImageProps, 'source'> & {
  receiptId: string;
  thumbnail?: boolean;
};

export function PrivateReceiptImage({ receiptId, thumbnail, ...props }: Props) {
  const [image, setImage] = useState<{ key: string; uri: string }>();
  const key =
    '/receipts/' +
    encodeURIComponent(receiptId) +
    '/image' +
    (thumbnail ? '?thumbnail=1' : '');
  useEffect(() => {
    const controller = new AbortController();
    const reader = new FileReader();
    reader.onload = () => {
      if (!controller.signal.aborted && typeof reader.result === 'string') {
        setImage({ key, uri: reader.result });
      }
    };
    apiClient
      .get<Blob>(key, { responseType: 'blob', signal: controller.signal })
      .then(blob => {
        if (!controller.signal.aborted && blob.type === 'image/jpeg')
          reader.readAsDataURL(blob);
      })
      .catch(() => {
        if (!controller.signal.aborted) setImage(undefined);
      });
    return () => {
      controller.abort();
      if (reader.readyState === 1) reader.abort();
    };
  }, [key]);
  return image?.key === key ? (
    <Image {...props} source={{ uri: image.uri }} />
  ) : null;
}
