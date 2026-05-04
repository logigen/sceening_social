FROM python:3.12-slim

WORKDIR /app

COPY notifier/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY notifier/notifier.py ./notifier.py

CMD ["python", "notifier.py"]
