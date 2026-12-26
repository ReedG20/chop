# Security

Please report security problems privately. Use [Report a vulnerability](https://github.com/ReedG20/chop/security/advisories/new) on GitHub, and don’t open a public issue or PR.

Include the Chop version, steps to reproduce it and what an attacker could do. We’ll work with you on a fix before publishing details.

Only the latest release gets security fixes. Official builds come from [trychop.dev](https://trychop.dev) and the [downloads repository](https://github.com/ReedG20/chop-releases/releases). They are signed and notarized by Apple, and updates must carry the same signature.

## Agent permissions

Chop runs coding agents on your Mac. The default, **Full access**, lets them run any command and change any file without asking. Instructions hidden in a project, a downloaded file or a web page could mislead an agent, so only open files you trust. For more control, choose **Auto**, **Auto-accept edits** or **Ask first** in **Settings → Agents → Permissions**.

An agent doing something its permission mode allows is not a vulnerability in Chop. Getting around the chosen mode is.
