import QRCode from 'qrcode';

export async function makeQr(text) {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }

  if (text.length === 0) {
    throw new RangeError('text must not be empty');
  }

  return QRCode.toBuffer(text, {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 4,
    scale: 8,
    color: {
      dark: '#000000FF',
      light: '#FFFFFFFF',
    },
  });
}
