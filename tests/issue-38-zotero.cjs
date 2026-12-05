const assert = require("node:assert/strict");
const fs = require("node:fs");
const { isDeepStrictEqual } = require("node:util");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const JSZip = require("jszip");

// Run inside real Zotero with an isolated database. Only item selection is
// substituted; commands, field validation, reads and saves use the add-on.
async function smoke(report, helpers) {
  const checks = {};
  const check = (name, actual, expected) => {
    checks[name] = { actual, expected };
  };
  try {
    const groups = Zotero.MenuManager._menuManager
      .getCustomMenuOptions("main/library/item")
      .filter((group) => group.pluginID === "journalabbr@zsc.com");
    const commands = groups.flatMap((group) =>
      group.menus.flatMap((menu) => menu.menus || []),
    );
    const invoke = async (pattern, item) => {
      helpers.Basefun.filterSelectedItems = () => [item];
      const command = commands.find((menu) => {
        let label;
        menu.onShowing?.(
          {},
          { menuElem: { setAttribute: (_key, value) => (label = value) } },
        );
        return menu.onCommand && pattern.test(label || "");
      });
      if (!command) throw Error("Missing menu command: " + pattern);
      await command.onCommand({}, {});
    };
    const make = async (type, fields) => {
      const item = new Zotero.Item(type);
      item.setField("title", "Issue 38 test item");
      for (const [key, value] of Object.entries(fields))
        item.setField(key, value);
      await item.saveTx();
      return item;
    };
    const abbr = (item) =>
      item.getField("extra").match(/^itemBoxRowabbr:\s*(.*)$/im)?.[1] || "";
    const journal = "Pattern Recognition";
    const isscc =
      "2024 IEEE International Solid- State Circuits Conference (ISSCC)";
    const transducers =
      "2023 International Conference on Solid-State Sensors and Actuators (Transducers)";
    const event = await make("conferencePaper", {
      conferenceName: isscc,
      proceedingsTitle: "Original proceedings",
      date: "2024-02-18",
      extra: "Other metadata",
    });
    const lower = await make("conferencePaper", {
      proceedingsTitle: "2022 Example Proceedings",
      date: "2022",
    });
    const journalItem = await make("journalArticle", {
      publicationTitle: journal,
      date: "2024",
    });
    const second = await make("conferencePaper", {
      conferenceName: transducers,
    });
    const candidate = await make("conferencePaper", {
      conferenceName: "Other conference name",
      proceedingsTitle: "2022 Example Proceedings",
    });
    const spaced = await make("conferencePaper", {
      conferenceName: "Research, Systems and Design",
      date: "2021",
    });
    const untouched = await make("conferencePaper", {
      conferenceName: "Unmatched",
      extra: "itemBoxRowabbr: Existing",
    });
    const exactMatch = await make("conferencePaper", {
      conferenceName: "Same Text",
      proceedingsTitle: "Distinct Proceedings",
      extra: "itemBoxRowabbr: Old",
    });
    const rules = report + ".rules.json";
    const csv = report + ".csv";
    Zotero.Prefs.set("journalabbr.replaceJsonFile", rules);
    Zotero.Prefs.set("journalabbr.input", csv);
    Zotero.Prefs.set("journalabbr.separator", ",");
    const rule = (
      itemType,
      searchField,
      searchString,
      replaceString,
      replaceField = "abbr",
    ) => ({
      itemType,
      searchField,
      searchType: "regex",
      searchString,
      replaceString,
      replaceField,
      methodName: "replace",
      replaceType: "regex",
    });
    await IOUtils.writeJSON(rules, [
      rule(
        "conferencePaper",
        "conferenceName",
        String.raw`/^(\d{4})\s+IEEE\s+International\s+Solid-?\sState\s+Circuits\s+Conference-?\s\((ISSCC)\)$/i`,
        "$1 $2",
      ),
      rule(
        "conferencePaper",
        "conferenceName",
        String.raw`/^(\d{4})\s+International\s+Conference\s+on\s+Solid\s*[-]?\sState\s+Sensors\s+and\s+Actuators\s\(Transducers\)$/i`,
        "$1 Transducers",
      ),
      rule(
        "journalArticle",
        "publicationTitle",
        "/^Pattern Recognition$/i",
        "PR",
      ),
      rule("journalArticle", "publicationTitle", "/^Other Journal$/i", "OJ"),
    ]);
    for (const item of [event, second, journalItem])
      await invoke(/^replace$/i, item);
    check(
      "JSON preserves first matching conference abbreviation",
      abbr(event),
      "2024 ISSCC",
    );
    check("Original rule requires a space in Solid-State", abbr(second), "");
    await IOUtils.writeJSON(rules, [
      rule(
        "conferencePaper",
        "conferenceName",
        String.raw`/^(\d{4})\s+International\s+Conference\s+on\s+Solid[-\s]+State\s+Sensors\s+and\s+Actuators\s*\(Transducers\)$/i`,
        "$1 Transducers",
      ),
      rule("conferencePaper", "conferenceName", "/^Other Conference$/", "OC"),
    ]);
    await invoke(/^replace$/i, second);
    check(
      "Corrected regex accepts the ordinary hyphen",
      abbr(second),
      "2023 Transducers",
    );
    check(
      "JSON preserves journal abbreviation on later miss",
      abbr(journalItem),
      "PR",
    );
    await IOUtils.writeJSON(rules, [
      rule(
        "conferencePaper",
        "conferenceName",
        "/^2022 Example Proceedings$/",
        "should not match",
      ),
      rule(
        "conferencePaper",
        "proceedingsTitle",
        "/^2022 Example Proceedings$/",
        "wrong field",
        "journalAbbreviation",
      ),
      rule(
        "conferencePaper",
        "proceedingsTitle",
        "/^2022 Example Proceedings$/",
        "2022 EP",
      ),
      rule("conferencePaper", "conferenceName", "/^Same Text$/", "Same Text"),
    ]);
    await invoke(/^replace$/i, lower);
    await invoke(/^replace$/i, exactMatch);
    check(
      "JSON continues past empty source and invalid destination",
      abbr(lower),
      "2022 EP",
    );
    check(
      "JSON copies an unchanged match when destination differs",
      abbr(exactMatch),
      "Same Text",
    );
    await IOUtils.writeUTF8(
      csv,
      journal +
        ",P. Recognit.\r\n" +
        isscc +
        ',ISSCC 2024\r\n2022 Example Proceedings,EP 2022\r\n"Research, Systems and Design",RSD 2021\r\n',
    );
    for (const item of [
      event,
      lower,
      journalItem,
      spaced,
      untouched,
      candidate,
    ])
      await invoke(/Custom journalabbr|自定义缩写/i, item);
    check(
      "CSV updates native journal abbreviation",
      journalItem.getField("journalAbbreviation"),
      "P. Recognit.",
    );
    check("CSV synchronizes journal abbr", abbr(journalItem), "P. Recognit.");
    check(
      "CSV uses conference name and explicit year from value",
      abbr(event),
      "ISSCC 2024",
    );
    check("CSV supports proceedings title", abbr(lower), "EP 2022");
    check(
      "CSV falls back when the populated conference name does not match",
      abbr(candidate),
      "EP 2022",
    );
    check(
      "CSV supports quoted titles containing delimiter",
      abbr(spaced),
      "RSD 2021",
    );
    check("CSV miss leaves existing abbr alone", abbr(untouched), "Existing");
    check(
      "Conference metadata remains unchanged",
      [
        event.getField("conferenceName"),
        event.getField("proceedingsTitle"),
        event.getField("date"),
        event.getField("extra").includes("Other metadata"),
      ],
      [isscc, "Original proceedings", "2024-02-18", true],
    );
    check(
      "Zotero does not support journalAbbreviation on conference items",
      Zotero.Utilities.fieldIsValidForType(
        "journalAbbreviation",
        "conferencePaper",
      ),
      false,
    );
    await helpers.Selected.transferAllItemsToCustomField(
      [event, spaced, untouched],
      true,
    );
    check(
      "Automatic fallback preserves custom conference abbreviations",
      abbr(event),
      "ISSCC 2024",
    );
    check(
      "Automatic fallback preserves existing unmatched abbreviation",
      abbr(untouched),
      "Existing",
    );
    await IOUtils.writeJSON(report, { version: Zotero.version, checks });
  } catch (error) {
    await IOUtils.writeJSON(report, {
      version: Zotero.version,
      checks,
      error: String(error),
      stack: error.stack,
    });
  }
}

async function run() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "journalabbr-smoke-"));
  const profile = path.join(root, "profile");
  const data = path.join(root, "library");
  fs.mkdirSync(path.join(profile, "extensions"), { recursive: true });
  fs.mkdirSync(data);
  const home = path.join(root, "home");
  fs.mkdirSync(home);
  const prefs = {
    "extensions.autoDisableScopes": 0,
    "extensions.enabledScopes": 1,
    "extensions.update.enabled": false,
    "app.update.auto": false,
    "extensions.zotero.useDataDir": true,
    "extensions.zotero.dataDir": data,
    "extensions.zoteroOpenOfficeIntegration.skipInstallation": true,
    "extensions.zoteroWinWordIntegration.skipInstallation": true,
    "extensions.zotero.debug.log": true,
    "extensions.zotero.debug.level": 5,
    "intl.locale.requested": "en-US",
    "datareporting.healthreport.uploadEnabled": false,
    "extensions.zotero.retractions.enabled": false,
    "extensions.zotero.sync.autoSync": false,
  };
  fs.writeFileSync(
    path.join(profile, "user.js"),
    Object.entries(prefs)
      .map(
        ([k, v]) =>
          "user_pref(" + JSON.stringify(k) + ", " + JSON.stringify(v) + ");",
      )
      .join("\n"),
  );
  const build = ".scaffold/build/";
  const baseline = process.env.BASELINE_XPI;
  const xpiBytes = fs.readFileSync(
    baseline || build + "zotero-journalabbr.xpi",
  );
  const update = JSON.parse(fs.readFileSync(build + "update.json"));
  if (!baseline)
    assert.equal(
      update.addons["journalabbr@zsc.com"].updates[0].update_hash,
      "sha512:" + crypto.createHash("sha512").update(xpiBytes).digest("hex"),
    );
  const xpi = await JSZip.loadAsync(xpiBytes, { checkCRC32: true });
  const bundleName = "content/scripts/journalabbr.js";
  const bundle = await xpi.file(bundleName).async("string");
  const end = bundle.lastIndexOf("})();");
  assert.ok(end > 0, "Could not find bundle closure");
  xpi.file(
    bundleName,
    bundle.slice(0, end) +
      "  Zotero.journalabbr.__smoke = {Basefun, Selected};\n" +
      bundle.slice(end),
  );
  const report = path.join(root, "result.json");
  const start = "  await Zotero.journalabbr.hooks.onStartup();";
  const bootstrap = await xpi.file("bootstrap.js").async("string");
  assert.equal(bootstrap.split(start).length, 2);
  xpi.file(
    "bootstrap.js",
    bootstrap.replace(
      start,
      start +
        "\n  void (" +
        smoke.toString() +
        ")(" +
        JSON.stringify(report) +
        ", Zotero.journalabbr.__smoke);",
    ),
  );
  fs.writeFileSync(
    path.join(profile, "extensions", "journalabbr@zsc.com.xpi"),
    await xpi.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }),
  );
  const logPath = path.join(root, "zotero.log");
  const log = fs.openSync(logPath, "w");
  const child = spawn(
    process.env.ZOTERO_EXE,
    ["-profile", profile, "-no-remote", "-ZoteroDebugText"],
    {
      env: {
        ...process.env,
        MOZ_HEADLESS: "1",
        ...(process.platform === "linux"
          ? {
              HOME: home,
              XDG_CACHE_HOME: path.join(home, "cache"),
              XDG_CONFIG_HOME: path.join(home, "config"),
            }
          : {}),
      },
      stdio: ["ignore", log, log],
      windowsHide: true,
    },
  );
  let startError;
  child.on("error", (error) => (startError = error));
  try {
    for (let i = 0; i < 150; i++) {
      if (startError) throw startError;
      if (fs.existsSync(report)) {
        const result = JSON.parse(fs.readFileSync(report));
        console.log(JSON.stringify(result, null, 2));
        assert.equal(result.version, process.env.ZOTERO_VERSION);
        assert.ok(!result.error, result.error);
        assert.equal(Object.keys(result.checks).length, 17);
        const failed = Object.entries(result.checks).filter(
          ([, values]) => !isDeepStrictEqual(values.actual, values.expected),
        );
        if (!baseline) assert.deepEqual(failed, []);
        else
          console.log(
            "Unmodified 0.7.16 differences: " +
              failed.map(([key]) => key).join("; "),
          );
        return;
      }
      if (child.exitCode !== null)
        throw Error("Zotero exited: " + child.exitCode);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw Error("Zotero test timed out");
  } catch (error) {
    console.error(
      fs.readFileSync(logPath, "utf8").split("\n").slice(-50).join("\n"),
    );
    throw error;
  } finally {
    child.kill();
    fs.closeSync(log);
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
