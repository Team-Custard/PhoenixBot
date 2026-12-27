const crypto = require("node:crypto");
const express = require("express");
const UserDB = require("../tools/UserDB");
const serverSettings = require("../tools/SettingsSchema");
const { request } = require("undici");
const settings = require("../config.json");

const router = express.Router();

// Only parse JSON for the route that needs it. A router-wide parser here used to
// run for every request on the site, including dashboard uploads, and rejected
// anything over 100 KB before the dashboard got to see it.

router.get("/api/login", async (req, res) => {
  const { code, branch } = req.query;
  if (!code) return res.status(400).send("Malformed url");
  await request(
    "https://discord.com/api/oauth2/token",
    {
      method: "POST",
      body: new URLSearchParams({
        client_id: branch == 'test' ? "1239263616025493504" : settings.dashboard.clientid,
        client_secret: branch == 'test' ? process.env["TESTSECRET"] : process.env[`CLIENTSECRET`],
        code,
        grant_type: "authorization_code",
        redirect_uri: `${settings.dashboard.devmode == true ? "http://localhost:8080" : settings.dashboard.fullredirecturl}/api/login`,
        scope: "applications.commands+bot",
      }).toString(),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
    },
  ).then(async (r) => {
    if (r.statusCode != 200) {
      console.log(await r.body.json());
      return res.sendStatus(r.statusCode);
    }
    res.redirect(`/success`);
  })
  .catch(() => res.status(500).send("Bot add failed"));
});

router.post("/api/utilities/activate",
  express.json(),
  /**
   *
   * @param {Request} req
   * @param {Response} res
   */
  async function(req, res) {
    const pubkey = req.body?.pubkey;
    const serverid = req.body?.server;
    // Without UTILSPUBKEY set, a request with no key used to match "undefined" and
    // could switch utilities on for any server.
    if (!sameSecret(pubkey, process.env["UTILSPUBKEY"])) return res.status(400).send(`The public key for your extension is invalid. Unfortunately you cannot use custom extension self hosts with Phoenix yet, however it is planned soon. Join the [Phoenix support server](https://discord.gg/PnUYnBbxER ) for more info on that`);
    const guild = await require("../web/discord").getGuild(String(serverid)).catch(() => null);
    if (!guild) {
      return res.status(400).send(`The selected bot is not in the server. Make sure you selected the right branch`);
    }
    try {
      const db = await serverSettings.findById(guild.id);
      if (!db) return res.status(400).send(`This server has no Phoenix settings yet.`);

      db.utilities = true;
      await db.save();
      await res.status(200).send("Success");
    }
 catch (err) {
      await res.status(400).send(`Unknown error, ${err}`);
    }


});

/** Compares a key from a request with the expected one in constant time. */
function sameSecret(given, expected) {
  if (typeof given !== "string" || typeof expected !== "string" || !expected) return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

router.get("/api/timefor/:id", async function(req, res) {
  const member = req.params.id;
  const usersettings = await UserDB.findById(
    member,
    UserDB.upsert,
  ).cacheQuery();
  if (!usersettings) {
    return res.send({ status: 400, message: "User have not setup UserDB." });
  }
  if (!usersettings.timezone) {
    return res.send({
      status: 400,
      message: "User does not have timezone setup.",
    });
  }

  const { isTimeZone, timeIn, dateIn } = require("../tools/timezones");
  if (!isTimeZone(usersettings.timezone)) {
    return res.send({ status: 400, message: "User's timezone isn't a known time zone." });
  }
  const date = new Date();
  const strTime = timeIn(date, usersettings.timezone, { period: false });
  const strDate = dateIn(date, usersettings.timezone);
  await res.send({ status: 200, id: member, time: strTime, date: strDate });
});

router.get("/api/pronouns/:id", async function(req, res) {
  const member = req.params.id;
  const usersettings = await UserDB.findById(
    member,
    UserDB.upsert,
  ).cacheQuery();
  if (!usersettings) {
    return res.send({ status: 400, message: "User have not setup UserDB." });
  }
  if (!usersettings.pronouns) {
    return res.send({
      status: 400,
      message: "User does not have pronouns setup.",
    });
  }

  await res.send({ status: 200, id: member, pronouns: usersettings.pronouns });
});

router.get("/api/socials/:id", async function(req, res) {
  const member = req.params.id;
  const usersettings = await UserDB.findById(
    member,
    UserDB.upsert,
  ).cacheQuery();
  if (!usersettings) {
    return res.send({ status: 400, message: "User have not setup UserDB." });
  }

  await res.send({
    status: 200,
    id: member,
    youtube: usersettings.socials.youtube,
    twitter: usersettings.socials.twitter,
    reddit: usersettings.socials.reddit,
    server: usersettings.socials.server,
  });
});

router.get("/api/profile/:id", async function(req, res) {
  const member = req.params.id;
  const usersettings = await UserDB.findById(
    member,
    UserDB.upsert,
  ).cacheQuery();
  if (!usersettings) {
    return res.send({ status: 400, message: "User have not setup UserDB." });
  }

  await res.send({
    status: 200,
    id: member,
    timezone: usersettings.timezone,
    pronouns: usersettings.pronouns,
    description: usersettings.description,
    socials: {
      youtube: usersettings.socials.youtube,
      twitter: usersettings.socials.twitter,
      reddit: usersettings.socials.reddit,
      server: usersettings.socials.server,
    },
    afk: { reason: usersettings.afk.status, timestamp: usersettings.afk.since },
  });
});

module.exports = router;
