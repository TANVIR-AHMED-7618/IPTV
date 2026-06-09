# MY IPTV v2

HTML, CSS, JavaScript দিয়ে তৈরি static IPTV playlist player।

## নতুন আপডেট
- Sidebar থেকে upload/load section সরিয়ে Header right side-এ `Add` dropdown দেওয়া হয়েছে।
- `Add Playlist` popup থেকে `.txt`, `.xlsx`, `.json`, `.m3u`, `.m3u8` playlist upload/load করা যাবে।
- `Add Link` popup থেকে সরাসরি `.m3u8`/stream link load করলে channel sidebar-এ যুক্ত হবে এবং player-এ play হবে।
- `Add Live` popup থেকে YouTube live/social/webpage/direct video link player frame-এ load করা যাবে।
- Sidebar category list এখন default collapsed থাকে। Category click করলে expand, আবার click করলে collapse হবে।
- Channel play করলে sidebar/list আর top-এ auto-scroll হবে না।
- Player topbar-এ `.m3u8` URL আর দেখানো হয় না।
- Player controls-এর black row background সরানো হয়েছে এবং controls center aligned করা হয়েছে।
- Autoplay blocked হলে muted autoplay retry যুক্ত করা হয়েছে।
- Player settings panel-এ optional proxy prefix রাখা হয়েছে।

## ব্যবহার
1. ZIP extract করুন।
2. `index.html` browser-এ open করুন।
3. Header-এর `Add` বাটন থেকে playlist/link/live source load করুন।

## সীমাবদ্ধতা
Frontend-only website CORS blocked, geo-blocked, DRM-protected বা offline IPTV stream play করাতে পারে না। YouTube/social/webpage live source iframe block করলে browser সেটি দেখাতে পারবে না। নিজের legal/local proxy থাকলে Settings panel-এর optional proxy prefix ব্যবহার করতে পারবেন।
