"""
Runs AI models outside the event loop, one job at a time per model.

A job uses several CPU cores for seconds or minutes. Each model has a thread of its own, so waiting
jobs never take the threads that answer all other requests.
"""

import asyncio
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable


class AIWorker:
    def __init__(self, name: str):
        self._thread = ThreadPoolExecutor(max_workers=1, thread_name_prefix=name)

    async def run(self, job: Callable[..., Any], *args: Any) -> Any:
        return await asyncio.get_running_loop().run_in_executor(self._thread, job, *args)
