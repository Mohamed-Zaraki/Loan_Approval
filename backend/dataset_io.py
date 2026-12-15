"""CSV loading shared by the dataset inspection and the training service."""

from pathlib import Path

import pandas as pd


def load_frame(path: Path, delimiter: str = ",", encoding: str = "utf-8") -> pd.DataFrame:
    """Read an uploaded CSV with the encoding and separator detected at upload."""
    read_encoding = "utf-8-sig" if encoding in ("utf-8", "utf-8-sig") else encoding
    frame = pd.read_csv(path, sep=delimiter, encoding=read_encoding, low_memory=False)
    frame.columns = [str(column).lstrip("\ufeff") for column in frame.columns]
    if frame.empty:
        raise ValueError("The dataset has no rows.")
    return frame
