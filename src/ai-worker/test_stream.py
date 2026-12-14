"""Run inside the AI worker image with /app on PYTHONPATH, without network access."""
import json
import unittest
from unittest.mock import patch

try:
    import httpx2 as httpx
except ImportError:
    import httpx
from openai import AsyncOpenAI
from main import app


class WorkerStream(unittest.IsolatedAsyncioTestCase):
    async def test_stream(self):
        def provider(request):
            body = json.loads(request.content)
            self.assertTrue(body["stream"])
            self.assertEqual(body["messages"][0]["role"], "system")
            self.assertEqual(body["messages"][1]["role"], "user")
            if body["messages"][1]["content"] == "busy":
                return httpx.Response(429, json={"error": {"message": "busy"}})
            chunks = [
                {"id": "test", "object": "chat.completion.chunk", "created": 1, "model": "test",
                 "choices": [{"index": 0, "delta": {"content": token}}]}
                for token in ["hello", "\nworld"]
            ]
            frames = "".join("data: " + json.dumps(chunk) + "\n\n" for chunk in chunks)
            return httpx.Response(200, headers={"content-type": "text/event-stream"},
                                  text=frames + "data: [DONE]\n\n")

        client = AsyncOpenAI(api_key="test", max_retries=0,
                             http_client=httpx.AsyncClient(transport=httpx.MockTransport(provider)))
        async with client, httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as api:
            with patch("main.get_cloud_client", return_value=client):
                for prompt, status in [(" ", 400), ("busy", 429), ("hello", 200)]:
                    response = await api.post("/generate/stream", json={"prompt": prompt})
                    self.assertEqual(response.status_code, status)
                    if status != 200:
                        payload = response.json()
                        self.assertIn("error", payload)
                        self.assertIn("message", payload)
                self.assertTrue(response.headers["content-type"].startswith("text/event-stream"))
                self.assertEqual(response.text, 'data: {"token": "hello"}\n\ndata: {"token": "\\nworld"}\n\ndata: [DONE]\n\n')


if __name__ == "__main__":
    unittest.main()
