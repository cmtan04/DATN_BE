export enum UserStatus {
  ACTIVE = 0,
  INACTIVE = 1,
  BLOCKED = 2,
}

export enum UserRole {
  ADMIN = 0,
  OWNER = 1,
  USER = 2,
}

export enum OwnerRequestStatus {
  NONE = 0,
  PENDING = 1,
  APPROVED = 2,
  REJECTED = 3,
}

export enum OtpPurpose {
  REG = 'REG',
  RESET = 'RESET',
  OWN = 'OWN',
}

export enum OwnerApplicationStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  /** Was approved; an admin took the owner role back. */
  REVOKED = 'REVOKED',
}
