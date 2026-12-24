const root='qrcode-terminal/vendor/QRCode';
const QR=require(root), qr=new QR(-1,require(root+'/QRErrorCorrectLevel').M);
qr.addData(require('fs').readFileSync(0,'utf8'));
qr.make();
process.stdout.write(JSON.stringify(qr.modules));
