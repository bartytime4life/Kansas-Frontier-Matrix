#!/usr/bin/env bash
# Write only a successfully rendered private report on the configured rotating volume.
set -euo pipefail
umask 077
export LC_ALL=C
drive=${KFM_FEED_VOLUME:?Missing feed volume}
root=${KFM_FEED_ROOT:?Missing feed root}
guard=${KFM_FEED_MOUNT_CHECK:?Missing mount check}
[[ "$drive" = /* && "$root" = "$drive/"* && "$guard" = /* ]] || exit 1
/usr/bin/python3 -IB "$guard"
mountpoint -q "$drive"
work="$root/data/work"
[[ "$(realpath -e "$work")" = "$work" ]] || exit 1
[[ "$(findmnt -n -o TARGET -T "$work" | tail -1)" = "$drive" ]] || exit 1
device=$(findmnt -n -o SOURCE -T "$work" | tail -1)
[[ "$(lsblk -dn -o ROTA "$device")" = 1 ]] || exit 1
# Keep the destination pinned during collection, including if an automount expires.
exec 9<"$work"
out=/proc/self/fd/9
tmp=$(mktemp "$out/.feed-monitor.XXXXXXXX")
trap 'rm -f -- "$tmp"' EXIT
journalctl --user -u 'kfm-sql-feed@*' --since '10 days ago' --no-pager -o cat \
  --grep='"event" *: *"feed_(done|failed|started)"' |
  /usr/bin/python3 -BsE -m tools.local_data.feed_board > "$tmp"
test -s "$tmp"
/usr/bin/python3 -IB "$guard"
mv -T -- "$tmp" "$out/KFM-Feed-Monitor.html"
