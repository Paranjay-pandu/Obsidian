# Aptos Gamified Trading Mastery Platform (POC)

This repository contains a full-stack proof of concept:

- Move smart contracts (modules): TierModule, ChallengeModule, CertificationModule, RewardsModule
- Node.js/Express backend bridging Angular UI to Aptos Testnet
- Angular frontend with dark Obsidian-inspired theme, minimalist Google UX style, GSAP animations
- Optional MongoDB for storing mirrored PoTS hashes and session metadata

## Architecture

[Angular UI] <--REST/SDK--> [Node Backend] <--Aptos SDK--> [MOVE Modules on Aptos Testnet]

MOVE Modules:
- TierModule: user points & tier
- ChallengeModule: dummy account creation & tracking
- CertificationModule: exam eligibility & completion
- RewardsModule: mint reward tokens/NFTs, boost capsules, snapshot storage

## Backend Endpoints

- POST /api/start-challenge
- POST /api/record-trade
- POST /api/claim-reward
- GET  /api/fetch-tier-status

## Development

See backend/ and obsidian/ folders for setup instructions.
