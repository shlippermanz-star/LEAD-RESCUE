import bcrypt from "bcryptjs";
import { z } from "zod";

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(200),
  password: z.string().min(10, "Password must be at least 10 characters").max(200),
});

export const hashPassword = (p: string) => bcrypt.hash(p, 12);
export const checkPassword = (p: string, hash: string) => bcrypt.compare(p, hash);

/** A valid bcrypt hash of a random string: compared against when an email doesn't exist, so the
 *  response takes the same time either way (attackers can't discover which emails have accounts). */
const DUMMY_HASH = "$2b$12$4fCi5.S539qEIATasu6vRut6ZTL7gfeezNcPJHQJpq55csYMyPuGC"; // hash of a discarded random value; cost 12 like real hashes
export const checkPasswordOrDummy = (p: string, hash: string | null | undefined) => bcrypt.compare(p, hash ?? DUMMY_HASH);
