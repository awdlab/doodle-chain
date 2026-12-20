type Environment = {
  production: boolean;
  /** Default: the page's origin. */
  apiUrl: string;
};

// Will be filled at runtime by loadEnv function
export const environment: Environment = {} as Environment;
