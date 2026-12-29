"""Einzelplatine ohne Rahmen als Specctra-DSN für den Autorouter ausgeben."""
import sys, pcbnew
b = pcbnew.LoadBoard(sys.argv[1]); assert pcbnew.ExportSpecctraDSN(b, sys.argv[2])
