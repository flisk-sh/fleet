# ADR: Fleet looks like one Flisk family

**Status:** Accepted by the owner
**Date:** 2026-12-27

## In short

- Fleet, Host, Code, Run My Agents and Inference get one look, modelled on the layout and motion of treg.to: warm paper, large light headings, one pixel word in each heading, soft cards and one moving picture.
- Fleet keeps what is its own: its green, its three pills in 3D, and a picture of what it does. An agent's request goes through one key to the cheapest provider and moves on when that one fails.
- The footer is the shared Flisk one (`https://flisk.si/assets/footer.js`). Fleet has no footer of its own. The links that only Fleet has stand in one row above it.
- Every page works without scripts and stands still for people who ask for less motion.

## Context

Each Flisk site had its own look, so nobody could see that they belong together. The owner asked for the treg.to style, chose it on a mock of Inference, and approved it for all five sites. Each site records its own decision.

## Considered options

| | Good | Bad |
| --- | --- | --- |
| **Shared style, own picture and colour (chosen)** | The sites are clearly related, and each one still shows what it does | The style lives in several repos and can drift apart |
| One shared stylesheet from flisk.si | No drift | One change could break five sites at once. Not worth it before the style has settled |
| Only new colours | Little work | The page would still explain Fleet in text, not show it |

## Decision

- **The home page** is `src/home.js`, with its files in `web/assets/home/`. `src/page.js` holds the colours and the header that all public pages share.
- **The numbers are real.** Providers, prices and states come from the same table as `/v1/prices`. The race shows the recorded run that `/demo` shows. The picture at the top is an example, and it says so to a screen reader.
- **Fonts and scripts come from our own host.** The pixel font is Handjet (OFL, its licence is beside it). The 3D mark uses three.js 0.128. It loads after the page and not when a browser asks to save data; the flat icon stands there until then.
- **The Console and Podlytics keep their layout.** The Console takes the new colours. Podlytics keeps its own dark design.

## Consequences

- Good: a visitor sees in one picture what Fleet does, and can make a provider fail to see the next one start.
- Good: a change to the shared footer reaches Fleet without a deploy.
- Bad: three.js adds about 120 KB for a mark that turns. The page does not wait for it.
- Bad: the shared footer needs scripts. Without them the row of Fleet links is all there is.
- After a change in `web/assets/home/`, run `bun scripts/home-assets.mjs`. It gives the files new addresses, because browsers keep the old ones for a year. A test fails when it was forgotten.
