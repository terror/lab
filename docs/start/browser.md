# Use the browser extension

The extension opens your own Lab beside the page you’re on. It can add that page
to your message, so you don’t have to copy anything.

<!-- picture panel -->

- **Add this page** puts the text of the page, or the PDF, in your message.
- **Add a screenshot** adds what you see.
- **Right-click** a selection, a link or an image to add just that.

<!-- end -->

Nothing is sent until you send the message.

## Get it

It isn’t in the Chrome or Firefox stores yet, so you install it by hand and it
doesn’t update itself. Start with the
[releases page](https://github.com/terror/lab/releases/latest).

<!-- choose -->

### Chrome, Edge and Brave

1. Download the file that ends in `chrome.zip` and open it, so that you have a
   folder. Keep the folder, because the browser reads the extension from it.
2. Go to `chrome://extensions` and turn on Developer mode.
3. Click Load unpacked and choose the folder.

To update it, replace what is in the folder and click the reload button on the
same page.

### Zen

1. Go to `about:config` and set `xpinstall.signatures.required` to `false`. Zen
   then installs any extension without checking who signed it, so only add ones
   you trust.
2. Download the file that ends in `firefox.xpi`.
3. Go to `about:addons`, click the gear, then Install Add-on From File, and
   choose it.

### Firefox

Firefox only keeps extensions that Mozilla has signed, and this one isn’t yet.
You can try it until you close Firefox:

1. Download the file that ends in `firefox.xpi`.
2. Go to `about:debugging`, then This Firefox.
3. Click Load Temporary Add-on and choose the file.

## Connect it to your Lab

Click the Lab button, or press Alt+Shift+L (Option+Shift+L on a Mac). Enter the
address you use for Lab in your browser and allow the extension to open it. If
you’re signed in to Lab there, you’re signed in here too.

To use a different one, right-click the Lab button and choose Use another Lab.

## More it can do

- **Several tabs at once**: press the button next to the camera and choose them.
- **YouTube videos** come with their transcript, if they have one.
- **Google Docs, Sheets and Slides** come in as files, if you’re allowed to
  download them. From a spreadsheet you get the sheet that is open.
- **Alt+Shift+A** adds the page without opening the panel first.
- **Type `lab` and a space** in the address bar, then a few words, to find a
  chat.
- **The number** on the Lab button counts chats that need you or have something
  new.

<!-- fold -->

## What it can read

It reads a page only when you add it. The first time you add something from the
panel, the browser asks whether the extension may read the websites you visit.
If you’d rather not allow that, right-click the page or a selection instead.
That works without it for most pages, but not for PDFs, Google files and some
images.
