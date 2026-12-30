import { ApplicationSettings } from '@nativescript/core';

/** Small string secrets that must survive restarts but never sit in readable preferences. */
export interface SecretVault {
    get(key: string): string | undefined;
    /** Throws when the platform store refuses the write. */
    set(key: string, value: string): void;
    remove(key: string): void;
}

const SERVICE = 'musicplayer';
const KEYSTORE = 'AndroidKeyStore';
const KEY_ALIAS = 'musicplayer_secrets';
const TRANSFORMATION = 'AES/GCM/NoPadding';
const TAG_BITS = 128;
const PREFERENCE_PREFIX = 'secure.';

function androidKey(): java.security.Key {
    const keystore = java.security.KeyStore.getInstance(KEYSTORE);
    // the one-argument overload takes a LoadStoreParameter, a null does not resolve to it at run time
    keystore.load(null, null);
    const existing = keystore.getKey(KEY_ALIAS, null);
    if (existing) {
        return existing;
    }
    const { KeyGenParameterSpec, KeyProperties } = android.security.keystore;
    const modes = Array.create('java.lang.String', 1);
    modes[0] = KeyProperties.BLOCK_MODE_GCM;
    const paddings = Array.create('java.lang.String', 1);
    paddings[0] = KeyProperties.ENCRYPTION_PADDING_NONE;
    const spec = new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(modes)
        .setEncryptionPaddings(paddings)
        .setKeySize(256)
        .build();
    const generator = javax.crypto.KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
    generator.init(spec);
    return generator.generateKey();
}

function encode(bytes: Parameters<typeof android.util.Base64.encodeToString>[0]): string {
    return android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP);
}

/** AES-GCM with a key that never leaves the Android Keystore; the preference holds `iv:ciphertext`. */
const androidVault: SecretVault = {
    get(key) {
        const stored = ApplicationSettings.getString(PREFERENCE_PREFIX + key, '');
        const [iv, cipherText] = stored.split(':');
        if (!iv || !cipherText) {
            return undefined;
        }
        try {
            const cipher = javax.crypto.Cipher.getInstance(TRANSFORMATION);
            cipher.init(javax.crypto.Cipher.DECRYPT_MODE, androidKey(), new javax.crypto.spec.GCMParameterSpec(TAG_BITS, android.util.Base64.decode(iv, android.util.Base64.NO_WRAP)));
            return new java.lang.String(cipher.doFinal(android.util.Base64.decode(cipherText, android.util.Base64.NO_WRAP)), 'UTF-8').toString();
        } catch (error) {
            // a restored backup keeps the preference but not the keystore key
            console.warn('secret unreadable, dropping it', key, error);
            ApplicationSettings.remove(PREFERENCE_PREFIX + key);
            return undefined;
        }
    },
    set(key, value) {
        const cipher = javax.crypto.Cipher.getInstance(TRANSFORMATION);
        cipher.init(javax.crypto.Cipher.ENCRYPT_MODE, androidKey());
        const cipherText = cipher.doFinal(new java.lang.String(value).getBytes('UTF-8'));
        ApplicationSettings.setString(PREFERENCE_PREFIX + key, `${encode(cipher.getIV())}:${encode(cipherText)}`);
    },
    remove(key) {
        ApplicationSettings.remove(PREFERENCE_PREFIX + key);
    }
};

function keychainQuery(key: string): NSMutableDictionary<string, unknown> {
    const query = NSMutableDictionary.new<string, unknown>();
    query.setObjectForKey(kSecClassGenericPassword, kSecClass);
    query.setObjectForKey(SERVICE, kSecAttrService);
    query.setObjectForKey(key, kSecAttrAccount);
    return query;
}

/** Generic password items in the Keychain, readable after the first unlock so a refresh can run with the screen off. */
const iosVault: SecretVault = {
    get(key) {
        const query = keychainQuery(key);
        query.setObjectForKey(kCFBooleanTrue, kSecReturnData);
        query.setObjectForKey(kSecMatchLimitOne, kSecMatchLimit);
        const result = new interop.Reference<NSData>();
        if (SecItemCopyMatching(query, result) !== 0 || !result.value) {
            return undefined;
        }
        return NSString.alloc().initWithDataEncoding(result.value, NSUTF8StringEncoding).toString();
    },
    set(key, value) {
        SecItemDelete(keychainQuery(key));
        const item = keychainQuery(key);
        item.setObjectForKey(NSString.stringWithString(value).dataUsingEncoding(NSUTF8StringEncoding), kSecValueData);
        item.setObjectForKey(kSecAttrAccessibleAfterFirstUnlock, kSecAttrAccessible);
        const status = SecItemAdd(item, null);
        if (status !== 0) {
            throw new Error(`Keychain refused the write (${status})`);
        }
    },
    remove(key) {
        SecItemDelete(keychainQuery(key));
    }
};

const platformVault = () => (__ANDROID__ ? androidVault : iosVault);

export const nativeVault: SecretVault = {
    get: (key) => platformVault().get(key),
    set: (key, value) => platformVault().set(key, value),
    remove: (key) => platformVault().remove(key)
};
