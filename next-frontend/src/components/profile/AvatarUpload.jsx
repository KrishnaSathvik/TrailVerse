import React, { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import imageUploadService from '../../services/imageUploadService';
import { useToast } from '../../context/ToastContext';
import Spinner from '../common/Spinner';
import { Camera, Lightbulb } from '@components/icons';
import { FieldMessage } from '../auth/AuthFields';

/** Drop or pick a photo; it is resized and uploaded, then handed to onAvatarChange. */
const AvatarUpload = ({ 
  onAvatarChange, 
  onUploadComplete,
  disabled = false,
  maxSize = 5 * 1024 * 1024, // 5MB default
  acceptedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp']
}) => {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const { showToast } = useToast();

  // Handle file drop/selection
  const onDrop = useCallback(async (acceptedFiles) => {
    const file = acceptedFiles[0];
    if (!file || disabled) return;

    setError(null);
    setUploading(true);

    try {
      // Validate file
      if (file.size > maxSize) {
        throw new Error(`File size too large. Maximum size is ${Math.round(maxSize / 1024 / 1024)}MB.`);
      }

      if (!acceptedTypes.includes(file.type)) {
        throw new Error('Invalid file type. Please use JPEG, PNG, GIF, or WebP.');
      }

      // Resize image for avatar (square, 400x400 max)
      const resizedBlob = await imageUploadService.resizeImage(file, 400, 400, 0.9);
      
      // Convert Blob back to File object with proper metadata
      const resizedFile = new File([resizedBlob], file.name, {
        type: file.type,
        lastModified: Date.now()
      });
      
      // Upload as profile picture
      const uploadResult = await imageUploadService.uploadProfilePicture(resizedFile);
      
      // Extract the relative path from the server URL (e.g., "profile/image.jpg")
      const relativePath = imageUploadService.extractRelativePath(uploadResult.url);
      
      // Get the uploaded image URL for API access
      const imageUrl = imageUploadService.getImageUrl(relativePath);
      
      // Update avatar
      onAvatarChange(imageUrl);
      
      // Call completion callback
      if (onUploadComplete) {
        onUploadComplete(uploadResult);
      }

    } catch (err) {
      console.error('Avatar upload error:', err);
      setError(err.message);
      showToast(err.message, 'error');
    } finally {
      setUploading(false);
    }
  }, [maxSize, acceptedTypes, onAvatarChange, onUploadComplete, showToast, disabled]);

  // Dropzone configuration
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/*': ['.jpeg', '.jpg', '.png', '.gif', '.webp']
    },
    maxFiles: 1,
    multiple: false
  });

  return (
    <div>
      <div
        {...getRootProps()}
        className="avatar-drop"
        data-active={isDragActive || undefined}
        aria-disabled={uploading || disabled || undefined}
      >
        <input {...getInputProps()} disabled={uploading || disabled} />
        {uploading ? (
          <p className="flex items-center gap-3"><Spinner size={24} />Uploading avatar...</p>
        ) : (
          <>
            <Camera className="h-6 w-6" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
            <p className="tv-h3">{isDragActive ? 'Drop your image here' : 'Upload Avatar'}</p>
            <p>Drag & drop an image, or click to select</p>
            <p>Supports: JPEG, PNG, GIF, WebP (max {Math.round(maxSize / 1024 / 1024)}MB)</p>
          </>
        )}
      </div>

      {error && (
        <div role="alert">
          <FieldMessage>{error}</FieldMessage>
          <button type="button" onClick={() => setError(null)} className="tv-more">Clear error</button>
        </div>
      )}

      <p className="acct-small">
        <Lightbulb className="mr-1 inline h-4 w-4 align-text-bottom" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />
        <strong>Tips:</strong> Use square images for best results. Images will be automatically resized to 400x400px.
      </p>
    </div>
  );
};

export default AvatarUpload;
