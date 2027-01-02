GIFT CARD WALLET

Put it online
1. Unzip this folder.
2. Upload the whole folder to any web host that gives you an https address.
   A static host is enough. There is no server or database to run.
3. Open the address on a phone.

The app must be served over https. It does not work if you open index.html from a folder.

Install it
iPhone: open the address in Safari, tap Share, then Add to Home Screen.
Android: open the address in Chrome, then tap Install.
On iPhone, install first and add cards after. The installed app and the Safari tab keep separate wallets.

Backups
Menu > Back up my wallet makes a password-protected file. On iPhone choose Save to Files > iCloud Drive.
The app asks again when cards have changed and the last backup is 7 or more days old.
A forgotten backup password cannot be reset.

Menu > Add a monthly backup alert makes a repeating calendar event.

Passcode (optional)
Menu > Set a passcode encrypts both saved copies and the backup key on the phone. It locks when the app is opened, and after 5 minutes away.
A forgotten passcode cannot be reset. Erase the wallet and restore a backup.
Without a passcode, any script on the same web address can read the cards. Give this app its own address.

At the store
Type the store's name in the box at the top to find its card. Put sister stores in a card's notes to find it by those names too.
Open a card > Use at checkout shows a large barcode on white. Then tap I used this card and enter the amount.

Cards that lose value
Enter the monthly fee and the date fees start. The app estimates the balance, moves the card up the stack and adds alerts.
Logging a purchase moves the fee date one year ahead, which follows US rules.

QR codes
Menu > Share this app with a QR code: a friend scans it with the iPhone camera.
Open a card > Give to a friend: the other person reads it with Add card > Scan a friend's code inside the app.

Put it on a friend's site
Either link to your copy:
  <a href="https://YOUR-ADDRESS/">Gift card wallet</a>
or upload this folder to their site, for example as /wallet/.
Each person's cards stay on their own phone. You cannot see them.
Any other script on the same web address can read the saved cards, so use an address you trust.

Update it
Change the files, then change VERSION at the top of sw.js. Phones get the new version on the next open or the one after.

Included libraries
zxing-wasm (MIT), tesseract.js and tesseract.js-core (Apache-2.0), English OCR data (Apache-2.0),
Gabarito and Figtree fonts (SIL Open Font License 1.1).
