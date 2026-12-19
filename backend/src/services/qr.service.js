const QRCode = require('qrcode');

async function generateQrDataUrl(text) {
  return QRCode.toDataURL(String(text), {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 320,
    color: {
      dark: '#18181B',
      light: '#FFFFFF'
    }
  });
}

async function generateQrSvg(text) {
  return QRCode.toString(String(text), {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 320,
    color: {
      dark: '#18181B',
      light: '#FFFFFF'
    }
  });
}

module.exports = {
  generateQrDataUrl,
  generateQrSvg
};
