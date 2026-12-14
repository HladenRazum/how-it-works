import { config } from "dotenv";

// Same files Next.js reads: .env.local wins over .env. Keys stay on your machine.
config({ path: [".env.local", ".env"], quiet: true });
