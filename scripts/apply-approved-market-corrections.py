#!/usr/bin/env python3
"""Apply the owner's four narrowly approved, source-checked page corrections.

This runs after all other build steps so hubs, aggregates, sitemaps, experience
boxes and the dated-brief archive remain byte-for-byte unaffected. It fails the
build if an expected old phrase or row has changed; review is then required.
Only the selected facts were checked on the date stated, not the whole pages.
"""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public' / 'writers' / 'writing'
DATE = '2026-11-19'


def replace(text, old, new, expected=1):
    found = text.count(old)
    if found != expected:
        raise ValueError(f'Expected {expected} occurrences, got {found}: {old[:100]!r}')
    return text.replace(old, new)


def row(text, label, value, note='', gap=False):
    pattern = (r'<div class="docket-row(?: gap)?"><dt>' + re.escape(label)
               + r'</dt><dd>.*?</dd></div>')
    note_html = f'<span class="docket-note">{note}</span>' if note else ''
    replacement = (f'<div class="docket-row{" gap" if gap else ""}"><dt>{label}</dt>'
                   f'<dd><b>{value}</b>{note_html}</dd></div>')
    result, count = re.subn(pattern, lambda _: replacement, text, flags=re.DOTALL)
    if count != 1:
        raise ValueError(f'Expected one {label!r} docket row; got {count}')
    return result


def add_scope(text, old_date, scope):
    old = f'Record last checked {old_date}.'
    new = (f'{old} Selected fields checked {DATE}: {scope}. '
           'Other fields were not fully reverified in this update.')
    return replace(text, old, new)


def sho(s):
    s = replace(s, 'paid in copies, 30-day response', '$25 plus a contributor copy, poetry submissions', 4)
    s = replace(s, 'pays one contributor&#x27;s copy', 'pays $25 per contributor plus one contributor&#x27;s copy', 4)
    s = replace(s, "pays one contributor's copy", "pays $25 per contributor plus one contributor's copy")
    s = replace(s, 'Payment is one contributor&#x27;s copy; $3 reading fee',
                '$25 per contributor plus one contributor&#x27;s copy; $3 reading fee', 2)
    s = replace(s, '<span class="docket-note">Not applicable — paid in copies.</span>', '')
    s = replace(s, 'No word or poem limit stated on the submissions page',
                'Up to five poems in one PDF or Word document', 2)
    s = replace(s, 'Paid in copies, not cash — the $3 fee is what makes the print run and the 30-day turnaround possible.',
                'The journal pays $25 per contributor plus one contributor copy; the listed reading fee is $3.')
    s = replace(s, 'This record holds no figure BRYME could compare, so no ranking appears above it. Where a rate is quoted per word, it is never ranked against a flat fee.',
                'The $25 payment is stated by the publisher; a comparison with other publications has not been verified.')
    return add_scope(s, '2026-09-30', 'payment and poetry submission count')


def pinhole(s):
    s = replace(s, 'No length limit stated on the guidelines page; photography in jpeg only',
                'Up to five poems; poems of no more than two standard pages are encouraged; photography in jpeg only', 2)
    return add_scope(s, '2026-09-30', 'poetry submission count and length guidance')


def analog(s):
    s = row(s, 'Simultaneous submissions',
            'Manual submissions: not accepted; electronic fact articles: not verified',
            'Analog says “No simultaneous submissions, please” in its manual-submission section. '
            'Whether that restriction also applies to electronic fact-article submissions is not verified; ask Analog before submitting elsewhere.', True)
    s = replace(s, 'Wants some prior publication', 'Any writer; judged on merit')
    s = replace(s, 'Simultaneous submissions — the guideline leaves this open, so declare it in your cover letter rather than assuming.',
                'Simultaneous submissions — the electronic fact-article policy is not verified; ask the publisher.')
    return add_scope(s, '2026-08-19', 'simultaneous-submission policy and writer experience')


def khoreo(s):
    s = row(s, 'Response time', 'Aims to respond within two weeks after each submission period closes')
    s = row(s, 'Simultaneous submissions', 'You may submit elsewhere at the same time',
            'Tell khōréō in the cover letter and withdraw the piece immediately if it is accepted elsewhere.')
    s = replace(s, 'This publication leaves 3 of the nine', 'This publication leaves 1 of the nine', 2)
    s = replace(s, '<li>Response time — expect to wait blind, and keep other pitches live.</li>', '')
    s = replace(s, '<li>Simultaneous submissions — the guideline leaves this open, so declare it in your cover letter rather than assuming.</li>', '')
    s = replace(s, 'Expected response:</b> Not stated',
                'Expected response:</b> Aims to respond within two weeks after each submission period closes')
    generic = ("If the publication does not state a response time, BRYME records that it is unknown. "
               "A follow-up is generally reasonable after a couple of weeks; if there is still no response, "
               "treat that as a likely non-acceptance rather than a rejection. Acceptance is normally "
               "communicated by the publication. If they accept, they will tell you exactly how to "
               "submit the final piece and, for most, how and when payment is made.")
    s = replace(s, generic, 'The publisher endeavors to respond within two weeks of the submission period closing. Check its official guidelines before following up.')
    return add_scope(s, '2026-10-03', 'response time and simultaneous-submission policy')


def main():
    jobs = {'sho-poetry-journal': sho, 'pinhole-poetry': pinhole,
            'analog-fact': analog, 'khoreo': khoreo}
    # Validate all transformations before writing any page.
    prepared = {}
    for slug, transform in jobs.items():
        path = PUBLIC / slug / 'index.html'
        prepared[path] = transform(path.read_text(encoding='utf-8'))
    for path, text in prepared.items():
        path.write_text(text, encoding='utf-8')
    print(f'approved market corrections: updated {len(prepared)} pages; selected fields checked {DATE}')


if __name__ == '__main__':
    main()
