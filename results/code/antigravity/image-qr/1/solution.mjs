import QRCode from 'qrcode';

export async function makeQr(text) {
  if (typeof text !== 'string' || text.length === 0) {
    throw new TypeError('QR code text must be a non-empty string');
  }

  return QRCode.toBuffer(text, {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 4,
    width: 300,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}
