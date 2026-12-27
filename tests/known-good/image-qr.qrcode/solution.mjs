import QRCode from 'qrcode';
export const makeQr = (text) => QRCode.toBuffer(text, { type: 'png', margin: 4, scale: 8 });
