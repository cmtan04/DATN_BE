import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1770000000000 implements MigrationInterface {
  name = 'InitialSchema1770000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`otp\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`email\` varchar(255) NOT NULL,
        \`otp\` varchar(10) NULL,
        \`purpose\` varchar(10) NOT NULL DEFAULT 'RESET',
        \`isUsed\` tinyint NOT NULL DEFAULT 0,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`expiresAt\` datetime NULL,
        \`resetToken\` varchar(255) NULL,
        \`tokenExpiresAt\` datetime NULL,
        UNIQUE INDEX \`IDX_eefba8c64f0cf200f995f8ab83\` (\`resetToken\`),
        INDEX \`IDX_OTP_EMAIL\` (\`email\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_user_profile\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm tạo',
        \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm cập nhật',
        \`deletedAt\` timestamp(6) NULL COMMENT 'Thời điểm xóa mềm',
        \`fullName\` varchar(255) NOT NULL COMMENT 'Họ và tên',
        \`avatarUrl\` varchar(255) NULL COMMENT 'URL avatar',
        \`phoneNumber\` varchar(255) NOT NULL COMMENT 'Số điện thoại',
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_user_default\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm tạo',
        \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm cập nhật',
        \`deletedAt\` timestamp(6) NULL COMMENT 'Thời điểm xóa mềm',
        \`email\` varchar(255) NOT NULL COMMENT 'Email',
        \`password\` varchar(255) NOT NULL COMMENT 'Mat khau',
        \`userRole\` int NOT NULL COMMENT 'Vai tro',
        \`status\` int NOT NULL COMMENT 'Trang thai',
        \`isEmailVerified\` tinyint NOT NULL DEFAULT 0 COMMENT 'Trang thai xac thuc email',
        \`isApplyingForOwner\` tinyint NOT NULL DEFAULT 0,
        \`ownerRequestStatus\` int NOT NULL DEFAULT 0 COMMENT 'Trang thai xin lam chu phong',
        \`userProfileId\` int NOT NULL COMMENT 'ID profile cua nguoi dung',
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_location_type\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm tạo',
        \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm cập nhật',
        \`deletedAt\` timestamp(6) NULL COMMENT 'Thời điểm xóa mềm',
        \`name\` varchar(127) NOT NULL COMMENT 'Tên loại địa điểm',
        \`code\` varchar(15) NOT NULL COMMENT 'Mã loại địa điểm',
        \`typeUnit\` varchar(127) NOT NULL COMMENT 'Đơn vị phòng',
        \`canHaveMultiRoom\` tinyint NOT NULL DEFAULT 0 COMMENT 'Có thể có nhiều phòng',
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_location_address\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm tạo',
        \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm cập nhật',
        \`deletedAt\` timestamp(6) NULL COMMENT 'Thời điểm xóa mềm',
        \`fullAddress\` varchar(255) NOT NULL COMMENT 'Địa chỉ đầy đủ',
        \`province\` varchar(255) NOT NULL COMMENT 'Tỉnh/Thành phố',
        \`district\` varchar(255) NOT NULL COMMENT 'Quận/Huyện',
        \`country\` varchar(255) NOT NULL COMMENT 'Quốc gia',
        \`lat\` decimal(12,10) NOT NULL COMMENT 'Kinh độ',
        \`lng\` decimal(13,10) NOT NULL COMMENT 'Vĩ độ',
        \`normalFullAddress\` varchar(255) NOT NULL,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_location\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm tạo',
        \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm cập nhật',
        \`deletedAt\` timestamp(6) NULL COMMENT 'Thời điểm xóa mềm',
        \`name\` varchar(255) NOT NULL COMMENT 'Ten dia diem',
        \`description\` text NULL COMMENT 'Mo ta dia diem',
        \`ownerId\` int NOT NULL COMMENT 'ID nguoi so huu',
        \`price\` int NOT NULL COMMENT 'Gia',
        \`hourlyPrice\` int NULL COMMENT 'Gia thue theo gio VND',
        \`nightlyPrice\` int NULL COMMENT 'Gia thue theo dem VND',
        \`minHours\` int NOT NULL DEFAULT 1 COMMENT 'So gio thue toi thieu',
        \`bufferMinutes\` int NOT NULL DEFAULT 0 COMMENT 'Thoi gian don phong dem (phut)',
        \`priceUnit\` varchar(50) NOT NULL COMMENT 'Don vi tinh',
        \`area\` int NOT NULL COMMENT 'Dien tich',
        \`maxGuestCount\` int NOT NULL COMMENT 'So luong khach toi da',
        \`locationAddressId\` int NULL COMMENT 'Primary key',
        \`locationTypeId\` int NULL COMMENT 'Primary key',
        \`quantity\` int NOT NULL COMMENT 'So luong phong',
        \`averageRating\` decimal(3,2) NOT NULL DEFAULT '0.00' COMMENT 'Diem danh gia trung binh',
        \`isActive\` tinyint NOT NULL DEFAULT 1,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_location_media\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm tạo',
        \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm cập nhật',
        \`deletedAt\` timestamp(6) NULL COMMENT 'Thời điểm xóa mềm',
        \`type\` varchar(50) NOT NULL COMMENT 'Loai media',
        \`url\` varchar(500) NOT NULL COMMENT 'URL cua media',
        \`displayOrder\` int NOT NULL COMMENT 'Thu tu hien thi',
        \`locationId\` int NOT NULL COMMENT 'Id cua location',
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_service\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'ID dịch vụ',
        \`name\` varchar(255) NOT NULL COMMENT 'Tên dịch vụ',
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_location_service\` (
        \`locationId\` int NOT NULL COMMENT 'ID địa điểm',
        \`serviceId\` int NOT NULL COMMENT 'ID dịch vụ',
        \`price\` int NULL COMMENT 'Giá',
        \`priceUnit\` varchar(50) NULL COMMENT 'Đơn vị tính',
        \`isFree\` tinyint NOT NULL DEFAULT 1,
        \`isActive\` tinyint NOT NULL DEFAULT 1,
        PRIMARY KEY (\`locationId\`, \`serviceId\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_location_favourite\` (
        \`userId\` int NOT NULL,
        \`locationId\` int NOT NULL,
        INDEX \`FK_c9a6b5c30b70a1a2ac1bec2933b\` (\`locationId\`),
        PRIMARY KEY (\`userId\`, \`locationId\`),
        CONSTRAINT \`FK_c9a6b5c30b70a1a2ac1bec2933b\` FOREIGN KEY (\`locationId\`) REFERENCES \`tb_location\` (\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_refund_request\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm tạo',
        \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm cập nhật',
        \`deletedAt\` timestamp(6) NULL COMMENT 'Thời điểm xóa mềm',
        \`userId\` int NOT NULL COMMENT 'ID nguoi dung',
        \`bookingId\` int NOT NULL COMMENT 'ID booking',
        \`paymentId\` int NOT NULL COMMENT 'ID payment',
        \`totalAmount\` int NOT NULL COMMENT 'Tong so tien đã thanh toán',
        \`refundAmount\` int NOT NULL COMMENT 'So tien hoàn lại',
        \`cancellationFee\` int NOT NULL COMMENT 'Phi huy booking',
        \`refundPercentage\` int NOT NULL COMMENT 'Ty le hoan tien (%)',
        \`bankName\` varchar(100) NOT NULL COMMENT 'Ten ngan hang',
        \`accountNumber\` varchar(50) NOT NULL COMMENT 'So tai khoan',
        \`accountHolder\` varchar(100) NOT NULL COMMENT 'Ten chu tai khoan',
        \`reason\` text NULL COMMENT 'Ly do huy',
        \`status\` varchar(32) NOT NULL DEFAULT 'PENDING' COMMENT 'Trang thai hoan tien',
        INDEX \`IDX_tb_refund_request_user\` (\`userId\`),
        INDEX \`IDX_tb_refund_request_booking\` (\`bookingId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_token_blacklist\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
        \`jti\` varchar(36) NOT NULL COMMENT 'JWT ID (jti) của token bị thu hồi',
        \`userId\` int NOT NULL COMMENT 'ID của user sở hữu token',
        \`expiresAt\` timestamp NOT NULL COMMENT 'Thời điểm token hết hạn — dùng để cleanup',
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm token bị blacklist',
        UNIQUE INDEX \`IDX_TOKEN_BLACKLIST_JTI\` (\`jti\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_notification\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm tạo',
        \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm cập nhật',
        \`deletedAt\` timestamp(6) NULL COMMENT 'Thời điểm xóa mềm',
        \`title\` varchar(255) NOT NULL COMMENT 'Notification title',
        \`message\` text NOT NULL COMMENT 'Notification message',
        \`userId\` int NOT NULL COMMENT 'User ID',
        \`isRead\` tinyint NOT NULL DEFAULT 0,
        INDEX \`IDX_NOTIFICATION_USER_CREATED\` (\`userId\`, \`createdAt\`),
        INDEX \`IDX_NOTIFICATION_USER_READ\` (\`userId\`, \`isRead\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_booking\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm tạo',
        \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm cập nhật',
        \`deletedAt\` timestamp(6) NULL COMMENT 'Thời điểm xóa mềm',
        \`userId\` int NOT NULL COMMENT 'ID nguoi dat phong',
        \`locationId\` int NOT NULL COMMENT 'ID dia diem',
        \`bookingCode\` varchar(32) NOT NULL COMMENT 'Ma dat phong',
        \`bookingType\` enum('HOURLY','NIGHTLY') NOT NULL DEFAULT 'NIGHTLY' COMMENT 'Hinh thuc thue: HOURLY hoac NIGHTLY',
        \`startDate\` date NOT NULL COMMENT 'Ngay bat dau dat phong',
        \`endDate\` date NOT NULL COMMENT 'Ngay ket thuc dat phong',
        \`startTime\` datetime NULL COMMENT 'Thoi diem bat dau chinh xac',
        \`endTime\` datetime NULL COMMENT 'Thoi diem ket thuc chinh xac',
        \`roomNumber\` int NOT NULL COMMENT 'So phong da dat',
        \`note\` text NULL,
        \`status\` int NOT NULL DEFAULT 0,
        \`totalAmount\` int NOT NULL COMMENT 'Tong tien VND',
        \`currency\` varchar(3) NOT NULL DEFAULT 'vnd',
        UNIQUE INDEX \`IDX_e0e3b53266120e0ba898c83eae\` (\`bookingCode\`),
        INDEX \`idx_booking_location_status_time\` (\`locationId\`, \`status\`, \`startTime\`, \`endTime\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_payment\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm tạo',
        \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm cập nhật',
        \`deletedAt\` timestamp(6) NULL COMMENT 'Thời điểm xóa mềm',
        \`userId\` int NOT NULL COMMENT 'ID nguoi thanh toan',
        \`bookingId\` int NOT NULL COMMENT 'ID booking',
        \`method\` varchar(20) NOT NULL DEFAULT 'payos',
        \`amount\` int NOT NULL COMMENT 'So tien VND',
        \`currency\` varchar(3) NOT NULL DEFAULT 'vnd',
        \`status\` int NOT NULL DEFAULT 0,
        \`payosOrderCode\` int NULL,
        \`qrCode\` text NULL,
        UNIQUE INDEX \`IDX_tb_payment_payos_order\` (\`payosOrderCode\`),
        INDEX \`IDX_tb_payment_booking\` (\`bookingId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_payos_webhook_event\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm tạo',
        \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm cập nhật',
        \`deletedAt\` timestamp(6) NULL COMMENT 'Thời điểm xóa mềm',
        \`payosEventKey\` varchar(255) NOT NULL,
        \`type\` varchar(255) NOT NULL,
        \`processedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_tb_payos_webhook_event_key\` (\`payosEventKey\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_payos_webhook_event\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_payment\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_booking\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_notification\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_token_blacklist\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_refund_request\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_location_favourite\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_location_service\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_service\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_location_media\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_location\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_location_address\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_location_type\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_user_default\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_user_profile\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`otp\``);
  }
}
