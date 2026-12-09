#!/bin/bash
sed -i 's/styles\[i\]\[format\] = value;/(styles[i] as any)[format] = value;/' src/lib/richText.tsx
