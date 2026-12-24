"""Run the installed site-check skill with the two demo viewport heights."""

import argparse
import importlib.util
import inspect
import sys
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument(
        "--skill-script",
        type=Path,
        default=Path.home() / ".agents/skills/site-check/scripts/check.py",
    )
    options, remaining = parser.parse_known_args()
    spec = importlib.util.spec_from_file_location("site_check_skill", options.skill_script)
    if spec is None or spec.loader is None:
        raise SystemExit("Cannot load the site-check skill script.")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    shoot = inspect.getsource(module.shoot)
    old = "height = {1440: 900, 768: 1024, 390: 844}.get(width, round(width * 0.62))"
    new = "height = {1920: 1080, 1366: 768, 1440: 900, 768: 1024, 390: 844}.get(width, round(width * 0.62))"
    if old not in shoot:
        raise SystemExit("The site-check viewport mapping changed. Review the wrapper.")
    exec(compile(shoot.replace(old, new), str(options.skill_script), "exec"), module.__dict__)
    sys.argv = [str(options.skill_script), *remaining]
    module.main()


if __name__ == "__main__":
    main()
