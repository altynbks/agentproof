"""Read local settings with hosting environment variables taking precedence."""

import os

from dotenv import dotenv_values


def read_settings(path):
    return {**dotenv_values(path), **os.environ}
