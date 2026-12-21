export interface Config {
  mail: {
    service: string;
    account: string;
    password: string;
  };
  /** The old MongoDB, read once into the Turso db while that is empty (see mongo-import.ts). */
  db?: {
    address: string;
    database: string;
  };
  debug: boolean;
}
