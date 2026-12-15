import 'dotenv/config';
export const env = {
  production: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 3020),
  appName: process.env.APP_NAME || 'Tempo',
  sessionSecret: process.env.SESSION_SECRET,
  trustProxy: process.env.TRUST_PROXY === '1',
};
export const databaseOptions = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'loadledger',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'loadledger',
  charset: 'utf8mb4',
  timezone: '+08:00',
  dateStrings: true,
  supportBigNumbers: true,
  bigNumberStrings: false,
  decimalNumbers: true,
  multipleStatements: false,
};
