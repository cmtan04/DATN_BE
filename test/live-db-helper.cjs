const path = require("path");
const dotenv = require("dotenv");
const mysql = require("mysql2/promise");
const bcrypt = require("bcrypt");

dotenv.config({ path: path.resolve(__dirname, "../.env"), quiet: true });

const ALLOWED_PREFIX = "e2e-uc01-";

function assertSafeIdentifier(value, kind) {
  if (!value || !String(value).startsWith(ALLOWED_PREFIX)) {
    throw new Error(
      `Refused unsafe ${kind}: "${value}" must start with "${ALLOWED_PREFIX}"`
    );
  }
}

async function getConnection() {
  const host = process.env.DB_HOST || "127.0.0.1";
  const port = Number(process.env.DB_PORT) || 3306;
  const user = process.env.DB_USERNAME;
  const password = process.env.DB_PASSWORD;
  const database = process.env.DB_DATABASE;
  return mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    charset: "utf8mb4",
  });
}

async function main() {
  const [, , cmd, ...args] = process.argv;
  const conn = await getConnection();

  try {
    if (cmd === "seed-user") {
      const [email, plainPassword, roleArg = "2", verifiedArg = "1"] = args;
      assertSafeIdentifier(email, "email");
      if (!plainPassword) throw new Error("Password is required");

      const userRole = Number(roleArg);
      const isEmailVerified = Number(verifiedArg) === 1 ? 1 : 0;
      const hash = await bcrypt.hash(plainPassword, 10);

      // Clean prior stale rows for exact same email first
      const [existing] = await conn.execute(
        "SELECT id, userProfileId FROM tb_user_default WHERE email = ?",
        [email]
      );
      if (Array.isArray(existing) && existing.length > 0) {
        const userIds = existing.map((r) => r.id);
        const profileIds = existing.map((r) => r.userProfileId).filter(Boolean);
        await conn.execute("DELETE FROM otp WHERE email = ?", [email]);
        for (const uid of userIds) {
          await conn.execute("DELETE FROM tb_owner_application WHERE userId = ?", [uid]);
        }
        await conn.execute("DELETE FROM tb_user_default WHERE email = ?", [email]);
        for (const pid of profileIds) {
          await conn.execute("DELETE FROM tb_user_profile WHERE id = ?", [pid]);
        }
      }

      const [profileRes] = await conn.execute(
        "INSERT INTO tb_user_profile (fullName, phoneNumber, avatarUrl) VALUES (?, ?, ?)",
        ["E2E Test User", "0912345678", null]
      );
      const profileId = profileRes.insertId;

      const [userRes] = await conn.execute(
        "INSERT INTO tb_user_default (email, password, userRole, status, isEmailVerified, isApplyingForOwner, ownerRequestStatus, userProfileId) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [email, hash, userRole, 0, isEmailVerified, 0, 0, profileId]
      );

      console.log(
        JSON.stringify({ id: userRes.insertId, profileId, email, userRole, isEmailVerified })
      );
      return;
    }

    if (cmd === "get-otp") {
      const [email, purpose = "REG"] = args;
      assertSafeIdentifier(email, "email");
      const [rows] = await conn.execute(
        "SELECT otp FROM otp WHERE email = ? AND purpose = ? AND isUsed = 0 ORDER BY id DESC LIMIT 1",
        [email, purpose]
      );
      if (!Array.isArray(rows) || rows.length === 0 || !rows[0].otp) {
        throw new Error(`No unused OTP found for ${email} (${purpose})`);
      }
      process.stdout.write(String(rows[0].otp));
      return;
    }

    if (cmd === "get-user") {
      const [email] = args;
      assertSafeIdentifier(email, "email");
      const [rows] = await conn.execute(
        `SELECT u.id, u.email, u.userRole, u.status, u.isEmailVerified, u.ownerRequestStatus,
                p.fullName, p.phoneNumber, p.avatarUrl
         FROM tb_user_default u
         LEFT JOIN tb_user_profile p ON p.id = u.userProfileId
         WHERE u.email = ? LIMIT 1`,
        [email]
      );
      if (!Array.isArray(rows) || rows.length === 0) {
        console.log("null");
        return;
      }
      console.log(JSON.stringify(rows[0]));
      return;
    }

    if (cmd === "cleanup") {
      const [prefix] = args;
      assertSafeIdentifier(prefix, "prefix");
      const likePattern = `${prefix}%`;

      const [users] = await conn.execute(
        "SELECT id, email, userProfileId FROM tb_user_default WHERE email LIKE ?",
        [likePattern]
      );
      const userIds = Array.isArray(users) ? users.map((u) => u.id) : [];
      const profileIds = Array.isArray(users)
        ? users.map((u) => u.userProfileId).filter(Boolean)
        : [];

      const [otpsRes] = await conn.execute(
        "DELETE FROM otp WHERE email LIKE ?",
        [likePattern]
      );

      let deletedApps = 0;
      for (const uid of userIds) {
        const [appRes] = await conn.execute(
          "DELETE FROM tb_owner_application WHERE userId = ?",
          [uid]
        );
        deletedApps += appRes.affectedRows || 0;
      }

      let deletedBlacklists = 0;
      for (const uid of userIds) {
        try {
          const [blRes] = await conn.execute(
            "DELETE FROM token_blacklist WHERE userId = ?",
            [uid]
          );
          deletedBlacklists += blRes.affectedRows || 0;
        } catch {
          // Ignore if schema uses different column or absent
        }
      }

      const [usersRes] = await conn.execute(
        "DELETE FROM tb_user_default WHERE email LIKE ?",
        [likePattern]
      );

      let deletedProfiles = 0;
      for (const pid of profileIds) {
        const [profRes] = await conn.execute(
          "DELETE FROM tb_user_profile WHERE id = ?",
          [pid]
        );
        deletedProfiles += profRes.affectedRows || 0;
      }

      console.log(
        JSON.stringify({
          prefix,
          deletedUsers: usersRes.affectedRows || 0,
          deletedProfiles,
          deletedApps,
          deletedBlacklists,
          deletedOtps: otpsRes.affectedRows || 0,
        })
      );
      return;
    }

    throw new Error(`Unknown command: ${cmd}`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
