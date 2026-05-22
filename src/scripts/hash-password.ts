import * as bcrypt from "bcryptjs";

async function main() {
  const [, , passwordArg, roundsArg] = process.argv;

  if (!passwordArg) {
    console.error("Usage: npm run hash-password -- <password> [rounds]");
    process.exit(1);
  }

  const saltRounds = Number.isFinite(Number(roundsArg))
    ? Number(roundsArg)
    : 10;

  try {
    const hash = await bcrypt.hash(passwordArg, saltRounds);
    console.log(hash);
    process.exit(0);
  } catch (err) {
    console.error("Failed to generate hash:", (err as Error).message);
    process.exit(1);
  }
}

main();
