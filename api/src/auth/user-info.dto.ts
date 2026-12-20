export class UserInfo {
  public id!: string;
  /** From the account (core). Missing in local dev mode. */
  public email?: string;
  /** In the account app's ADMIN_IDS: may open the admin area. Only set on GET /me. */
  public admin?: boolean;
}
