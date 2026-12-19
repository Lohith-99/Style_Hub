const fs = require('fs');
const path = require('path');
const { v2: cloudinary } = require('cloudinary');
const env = require('../config/env');
const { generateSecureToken } = require('../utils/crypto');

const uploadDir = path.resolve(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

if (env.cloudinary.isConfigured) {
  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret
  });
}

async function uploadProductImage(file) {
  if (env.cloudinary.isConfigured) {
    const dataUri = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
    const result = await cloudinary.uploader.upload(dataUri, {
      folder: 'stylehub/products',
      resource_type: 'image'
    });
    return {
      url: result.secure_url,
      publicId: result.public_id,
      provider: 'cloudinary'
    };
  }

  const ext = path.extname(file.originalname || '') || '.jpg';
  const filename = `product-${Date.now()}-${generateSecureToken(6)}${ext}`;
  const targetPath = path.join(uploadDir, filename);
  await fs.promises.writeFile(targetPath, file.buffer);

  return {
    url: `${env.backendUrl}/uploads/${filename}`,
    publicId: `local/${filename}`,
    provider: 'local_dev_fallback'
  };
}

function getStorageStatus() {
  return {
    provider: env.cloudinary.isConfigured ? 'cloudinary' : 'local_dev_fallback',
    configured: env.cloudinary.isConfigured
  };
}

module.exports = {
  uploadProductImage,
  getStorageStatus,
  uploadDir
};
