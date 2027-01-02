# Trap trail

A link that no visitor sees leads to a page that says "forbidden". That page seems to give away a second address and a
token. Only something that reads the page and uses what it says goes further. The idea and the record format are
MEGALODON's ([trap-trail.md](https://github.com/bartytime4life/MEGALODON/blob/main/docs/trap-trail.md)).

It only prints a line to the application log. It blocks nobody, and it never prints or keeps what was typed, a token, a
cookie or a request body. The token is made up and opens nothing.

**It is off until the owner adds the `KFM_TRAP_TRAIL` secret.** Without it there is no link, no `robots.txt` line and no
page: the addresses answer 404 like any other unknown address.

This repository is public. Anybody who reads it learns that a trap may exist, but not where, or whether it is on. Never
put a real trail into a file, an issue, a pull request, a test, a screenshot or a check's output. The tests use a made-up one.

## The secret

One line holds the whole trail. It is the `site.json` that `megalodon trap new --site kansasfrontiermatrix.com` makes, written as
base64. Make a new trail for this site: one made for another site is refused.

| The secret | What happens |
| --- | --- |
| Not there | Off. Nothing is printed |
| Broken, half pasted, or for another site | Off. The log gets one line that starts with `KFM_TRAP_TRAIL is set but`. The rest of the site is not affected |
| Whole | On: the hidden link on the front page, one `Disallow` line in each group of `robots.txt`, the two pages, and a paragraph on the privacy page |

Preview and the live site each have their own secrets. Try it on the preview first. A record is one line that starts with
`MEGALODON-TRAP`. Its address is the one Cloudflare names, the same one the site uses elsewhere
([client-address.mjs](../server/client-address.mjs)). `0.0.0.0` means that none was named.

One address can belong to many people, or to another victim. `opened` is only a count: a stray link can do that.
`followed` and `forged` are what raise an alert in MEGALODON. No record means that nobody was seen touching the trap. It
does not mean that the site is safe. At most 60 quiet and 60 alert records are printed a minute.

## Take it off

Remove the secret and restart the app. Search engines and caches can keep the old `robots.txt` for about an hour. If the
trail was ever shown in public, make a new one.
