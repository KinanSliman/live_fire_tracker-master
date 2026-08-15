import dotenv from "dotenv";

dotenv.config();

export default {
  MAP_KEY: process.env.MAP_KEY,
  MONGODB_USERNAME: process.env.MONGODB_USERNAME,
  MONGODB_PASSWORD: process.env.MONGODB_PASSWORD,
};
