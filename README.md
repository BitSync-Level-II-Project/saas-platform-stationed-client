# SiteTrace Stationed Client

SiteTrace Stationed Client is the mobile app for a phone mounted at a fixed business location, such as a warehouse receiving dock. A technician places and pairs the phone once. The goal is for the station to receive tasks from the SiteTrace web portal, guide the person presenting an item by voice, capture its label and photo, and submit the record automatically when a connection is available.

## Current checkpoint

The first checkpoint covers the Welcome screen and setup instructions. From **Welcome to SiteTrace Station**, tap **Set up this station**, read the placement instructions, then tap **Back to welcome**.

## Run locally on Android

1. Open PowerShell in the `saas-platform-stationed-client` repository.
2. Install the locked dependencies and start Expo.

   ```powershell
   npm.cmd ci
   npm.cmd start
   ```

3. Connect the Android phone and PC to the same Wi-Fi network. Open a compatible version of Expo Go on the phone and scan the QR code displayed in the terminal.
4. Verify the Welcome → setup instructions → Welcome flow on the phone.
