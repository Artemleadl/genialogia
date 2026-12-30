#!/usr/bin/env python3
"""Генератор озвучки семейной хроники через ElevenLabs SDK."""
import argparse
import os
from pathlib import Path
from dotenv import load_dotenv
from elevenlabs import ElevenLabs, VoiceSettings

load_dotenv(Path(__file__).with_name('.env'))


def get_client() -> ElevenLabs:
    api_key = os.environ.get('ELEVENLABS_API_KEY')
    if not api_key:
        raise RuntimeError('ELEVENLABS_API_KEY не найден в .env или окружении')
    return ElevenLabs(api_key=api_key)


def list_male_voices() -> None:
    client = get_client()
    voices = client.voices.get_all().voices
    for v in voices:
        labels = v.labels or {}
        if labels.get('gender') == 'male' or v.category == 'premade':
            print(f"{v.voice_id} | {v.name} | cat={v.category} | {labels}")


def synthesize(
    text: str,
    voice_id: str,
    out_path: Path,
    model_id: str = 'eleven_multilingual_v2',
    speed: float = 0.85,
) -> None:
    client = get_client()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if model_id.startswith('eleven_v4'):
        settings = VoiceSettings(stability=0.55, similarity_boost=0.78)
    else:
        settings = VoiceSettings(stability=0.58, similarity_boost=0.78, style=0.15, speed=speed)
    audio = client.text_to_speech.convert(
        text=text,
        voice_id=voice_id,
        model_id=model_id,
        voice_settings=settings,
    )
    with open(out_path, 'wb') as f:
        for chunk in audio:
            f.write(chunk)
    print(f'Saved: {out_path} ({out_path.stat().st_size} bytes)')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--list-voices', action='store_true')
    parser.add_argument('--voice-id', default='JBFqnCBsd6RMkjVDRZzb')  # George
    parser.add_argument('--model-id', default='eleven_multilingual_v2')
    parser.add_argument('--speed', type=float, default=0.85)
    parser.add_argument('--text', default='')
    parser.add_argument('--out', default='audio/samples/sample-elevenlabs.mp3')
    args = parser.parse_args()

    if args.list_voices:
        list_male_voices()
    elif args.text:
        synthesize(args.text, args.voice_id, Path(args.out), args.model_id, args.speed)
    else:
        parser.print_help()
