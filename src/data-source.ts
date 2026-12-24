import * as dotenv from 'dotenv';
import * as mysql from 'mysql2';
import { DataSource, DataSourceOptions } from 'typeorm';
import { TBLocationAddress } from './entities/location/location-address.entity';
import { TBLocationMedia } from './entities/location/location_media.entity';
import { TBLocationService } from './entities/location/location_service.entity';
import { TBLocationType } from './entities/location/location_type.entity';
import { TBLocation } from './entities/location/location.entity';
import { TBLocationReview } from './entities/location/location_review.entity';
import { TBLocationUnlockRequest } from './entities/location/location_unlock_request.entity';
import { TBLocationQuestion } from './entities/location/location_question.entity';
import { TBReviewReport } from './entities/location/review_report.entity';
import { TBLocationAvailability } from './entities/location_availability.entity';
import { TBService } from './entities/service.entity';
import { TBNotification } from './entities/notifications.entity';
import { TBUserDeviceToken } from './entities/user_device_token.entity';
import { TBBooking } from './entities/booking.entity';
import { TBPayment } from './entities/payment.entity';
import { TBPayosWebhookEvent } from './entities/payos-webhook-event.entity';
import { TBUserDefault } from './entities/user/user_default.entity';
import { TBUserProfile } from './entities/user/user_profile.entity';
import { TBAccountUnlockRequest } from './entities/user/account_unlock_request.entity';
import { TBOwnerApplication } from './entities/user/owner_application.entity';
import { TBOTP } from './entities/otp.entity';
import { TBLocationFavourite } from './entities/location/location_favourite.entity';
import { TBRefundRequest } from './entities/refund_request.entity';
import { TBOwnerBankAccount } from './entities/owner_bank_account.entity';
import { TBOwnerPayout } from './entities/owner_payout.entity';
import { TBBankTransfer } from './entities/bank_transfer.entity';
import { TBTokenBlacklist } from './entities/token_blacklist.entity';

dotenv.config();

const dbCa = process.env.DB_CA?.trim();

// The server may run on Vietnam time: CURRENT_TIMESTAMP would then come back 7
// hours ahead, because `timezone: 'Z'` below only tells the client to read UTC.
const createPool = (options: mysql.PoolOptions): mysql.Pool => {
  const pool = mysql.createPool(options);
  pool.on('connection', (connection) => {
    connection.query("SET time_zone = '+00:00'");
  });
  return pool;
};

export const utcDriver = {
  connectorPackage: 'mysql2',
  driver: { ...mysql, createPool },
} as const;

const baseDataSourceOptions: DataSourceOptions = {
  type: 'mysql',
  ...utcDriver,
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 3306,
  username: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE,
  ...(dbCa || process.env.DB_SSL === 'true'
    ? {
        ssl: {
          ...(dbCa ? { ca: dbCa } : {}),
          rejectUnauthorized: true,
        },
      }
    : {}),
  charset: 'utf8mb4',
  timezone: 'Z',
  entities: [
    TBLocation,
    TBLocationReview,
    TBReviewReport,
    TBLocationQuestion,
    TBLocationUnlockRequest,
    TBLocationAvailability,
    TBLocationAddress,
    TBLocationMedia,
    TBLocationService,
    TBLocationType,
    TBBooking,
    TBNotification,
    TBUserDeviceToken,
    TBPayment,
    TBPayosWebhookEvent,
    TBService,
    TBUserDefault,
    TBUserProfile,
    TBOwnerApplication,
    TBAccountUnlockRequest,
    TBOTP,
    TBLocationFavourite,
    TBRefundRequest,
    TBTokenBlacklist,
    TBOwnerBankAccount,
    TBOwnerPayout,
    TBBankTransfer,
  ],
};

export const dataSourceOptions: DataSourceOptions = {
  ...baseDataSourceOptions,
  synchronize: process.env.TYPEORM_SYNC === 'true',
};

export const cliDataSourceOptions: DataSourceOptions = {
  ...baseDataSourceOptions,
  migrations: ['src/migrations/*.ts'],
};

const dataSource = new DataSource(cliDataSourceOptions);
export default dataSource;
