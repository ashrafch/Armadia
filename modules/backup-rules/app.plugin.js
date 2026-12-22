const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

/**
 * Android backup rules. The rules shipped by expo-secure-store save only the
 * preferences, so moving to a new phone would lose the whole wardrobe.
 * SecureStore is always left out: its entries cannot be decrypted elsewhere.
 */
const PREFERENCES = `<include domain="sharedpref" path="."/>
    <exclude domain="sharedpref" path="SecureStore"/>`;

const FILES = {
  // Android 12 and later. The cloud quota is 25 MB, too little for the photos, and a
  // wardrobe without photos would be broken: only a direct phone-to-phone copy has it all.
  armadia_data_extraction_rules: `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>
    ${PREFERENCES}
  </cloud-backup>
  <device-transfer>
    <exclude domain="sharedpref" path="SecureStore"/>
  </device-transfer>
</data-extraction-rules>
`,
  // Android 11 and earlier.
  armadia_backup_rules: `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
    ${PREFERENCES}
</full-backup-content>
`,
};

module.exports = function withBackupRules(config) {
  config = withDangerousMod(config, ['android', (mod) => {
    const folder = join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    mkdirSync(folder, { recursive: true });
    for (const [name, content] of Object.entries(FILES)) writeFileSync(join(folder, `${name}.xml`), content);
    return mod;
  }]);
  return withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    application.$['android:dataExtractionRules'] = '@xml/armadia_data_extraction_rules';
    application.$['android:fullBackupContent'] = '@xml/armadia_backup_rules';
    return mod;
  });
};
