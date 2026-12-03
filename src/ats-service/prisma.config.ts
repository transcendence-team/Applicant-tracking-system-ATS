import "dotenv/config";
import { dirname } from "node:path";
import { defineConfig, env } from "prisma/config";

const prismaDir = process.env.ATS_SCHEMA_PATH
  ? dirname(process.env.ATS_SCHEMA_PATH)
  : "../postgres/ats-db/prisma";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: `${prismaDir}/migrations`,
    seed: "tsx scripts/prepare-schema.mjs --seed",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});