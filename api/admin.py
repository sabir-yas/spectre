"""Administration from the server's shell: there are no admin endpoints to attack.

    python -m api.admin invite [--owner] [--label NAME] [--days N]
    python -m api.admin list | revoke ID
    python -m api.admin voice on | off | status
"""
import argparse
from datetime import datetime, timezone

from .config import Config
from .ledger import Ledger


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m api.admin")
    commands = parser.add_subparsers(dest="command", required=True)
    new = commands.add_parser("invite", help="create an invitation link")
    new.add_argument("--owner", action="store_true", help="for your own testing, from the owner's pool")
    new.add_argument("--label", default="")
    new.add_argument("--days", type=int)
    commands.add_parser("list")
    commands.add_parser("revoke").add_argument("id", type=int)
    commands.add_parser("voice").add_argument("state", choices=["on", "off", "status"])
    args = parser.parse_args(argv)

    config = Config.from_env()
    ledger = Ledger(config.data_dir / "spectre.db")
    day = lambda at: datetime.fromtimestamp(at, timezone.utc).strftime("%Y-%m-%d")
    if args.command == "invite":
        kind = "owner" if args.owner else "reviewer"
        token = ledger.invite(kind, args.days or config.voice.invite_days, args.label)
        # After "#", so the token never reaches a server log or a referrer.
        print(f"{config.origins[0]}/invite#{token}\nShown once: only its hash is stored.")
    elif args.command == "list":
        for number, kind, label, expires, revoked, calls, seconds in ledger.invites():
            state = "revoked" if revoked else f"until {day(expires)}"
            print(f"{number}  {kind:8}  {state:16}  {calls} calls  {seconds / 60:.1f} min  {label}")
    elif args.command == "revoke":
        print("Revoked." if ledger.revoke(args.id) else "No such invitation.")
    else:
        if args.state != "status":
            ledger.switch(args.state == "on")
        off = ledger.switched_off()
        print(f"configured: {'on' if config.voice.enabled else 'off'}; switch: {'off (' + off + ')' if off else 'on'}")
        for pool, calls, seconds, credits in ledger.usage():
            print(f"this month  {pool:8}  {calls} calls  {seconds / 60:.1f} min  {credits:g} credits reported")


if __name__ == "__main__":
    main()
