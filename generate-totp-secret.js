const { generateSecret } = require('otplib');

console.log('====================================================');
console.log('🔐 DỰ ÁN TIPS HUB — KHỞI TẠO TOTP SECRET');
console.log('====================================================');

try {
  // Generate a secret key in base32 format
  const secret = generateSecret();

  console.log('Secret key của bạn (dùng để cấu hình trong .env):');
  console.log(`\n👉  ADMIN_TOTP_SECRET=${secret}\n`);

  console.log('----------------------------------------------------');
  console.log('💡 HƯỚNG DẪN THIẾT LẬP TRÊN ĐIỆN THOẠI:');
  console.log('1. Mở ứng dụng Google Authenticator (hoặc Microsoft Authenticator).');
  console.log('2. Nhấn vào dấu "+" ở góc dưới bên phải.');
  console.log('3. Chọn "Nhập khóa thiết lập" (Enter setup key).');
  console.log('4. Nhập các thông tin sau:');
  console.log(`   - Tên tài khoản (Account name): Tips Hub Admin`);
  console.log(`   - Khóa của bạn (Your key): ${secret}`);
  console.log('   - Loại khóa (Type of key): Dựa trên thời gian (Time-based)');
  console.log('5. Nhấn "Thêm" (Add). App sẽ bắt đầu tạo mã xác thực 6 chữ số thay đổi mỗi 30 giây.');
  console.log('----------------------------------------------------');
  console.log('👉 Vui lòng lưu biến ADMIN_TOTP_SECRET trên vào file .env trên server.');
  console.log('====================================================');
} catch (err) {
  console.error('Lỗi khi khởi tạo TOTP secret:', err);
}
