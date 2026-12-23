from contextlib import contextmanager
from pathlib import Path

from dotenv import dotenv_values, load_dotenv
from fi_instrumentation import register
from fi_instrumentation.fi_types import ProjectType
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import ConsoleSpanExporter, SimpleSpanProcessor
from traceai_openai import OpenAIInstrumentor


@contextmanager
def start_tracing(env_file: Path, output: Path):
    settings = dotenv_values(env_file) if env_file.exists() else {}
    credentials = [bool(settings.get(key)) for key in ("FI_API_KEY", "FI_SECRET_KEY")]
    if any(credentials) and not all(credentials):
        raise ValueError("Set both FI_API_KEY and FI_SECRET_KEY in .env")
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("a", encoding="utf-8") as stream:
        if all(credentials):
            load_dotenv(env_file, override=True)
            provider = register(project_type=ProjectType.OBSERVE,
                                project_name=settings.get("FI_PROJECT_NAME") or "AgentProof",
                                verbose=False)
        else:
            print("Future AGI credentials absent. Recording locally.")
            provider = TracerProvider()
        exporter = ConsoleSpanExporter(out=stream, formatter=lambda span: span.to_json(indent=None) + "\n")
        provider.add_span_processor(SimpleSpanProcessor(exporter))
        instrumentor = OpenAIInstrumentor()
        try:
            instrumentor.instrument(tracer_provider=provider)
            yield provider.get_tracer("agentproof")
        finally:
            instrumentor.uninstrument()
            provider.shutdown()
