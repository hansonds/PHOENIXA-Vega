#!/bin/bash
# media, live channel, Jellyfin
mkdir -p /tmp/www /tmp/media/Movies /tmp/media/Shows /tmp/jfc; echo '{"n":0}' > /tmp/www/cmd.json
F="ffmpeg -hide_banner -loglevel error -y"
$F -f lavfi -i testsrc2=s=1280x720:r=24 -f lavfi -i sine=f=300 -t 240 -c:v libx264 -preset ultrafast -pix_fmt yuv420p -g 48 -c:a aac -ac 2 /tmp/base.mp4
python3 - <<'P'
def t(s):return '%02d:%02d:%02d,000'%(s//3600,s//60%60,s%60)
for l,w in(('en','English line'),('de','Deutsche Zeile')):
  open(f'/tmp/{l}.srt','w').write(''.join(f'{i+1}\n{t(i*4)} --> {t(i*4+3)}\n{w} {i+1}\n\n' for i in range(58)))
P
mk() { mkdir -p "$(dirname "$1")"; $F -i /tmp/base.mp4 -i /tmp/en.srt -i /tmp/de.srt -map 0 -map 1 -map 2 -c copy -c:s srt -metadata:s:s:0 language=eng -metadata:s:s:1 language=ger -metadata:s:a:0 language=eng "$1"; }
M=/tmp/media/Movies; mk "$M/Big Buck Bunny (2008)/Big Buck Bunny (2008).mkv"
mkdir -p "$M/Sintel (2010)" "$M/Tears of Steel (2012)" "$M/Elephants Dream (2006)"
$F -i /tmp/base.mp4 -c copy -movflags +faststart /tmp/www/fast.mp4; $F -i /tmp/base.mp4 -c copy /tmp/www/a.mkv
$F -i /tmp/base.mp4 -c copy "$M/Sintel (2010)/Sintel (2010).mkv"
$F -i /tmp/base.mp4 -c copy -movflags +faststart "$M/Tears of Steel (2012)/Tears of Steel (2012).mp4"
$F -i /tmp/base.mp4 -c copy "$M/Elephants Dream (2006)/Elephants Dream (2006).mkv"; cp /tmp/en.srt "$M/Elephants Dream (2006)/Elephants Dream (2006).en.srt"
for e in 1 2 3; do mk "/tmp/media/Shows/Pioneer One (2010)/Season 01/Pioneer One S01E0$e.mkv"; done
mkdir -p /tmp/www/live
(ffmpeg -loglevel error -re -stream_loop -1 -i /tmp/base.mp4 -c copy -f hls -hls_time 4 -hls_list_size 6 -hls_flags delete_segments+omit_endlist /tmp/www/live/a.m3u8 &)
cat > /tmp/www/list.m3u <<'M'
#EXTM3U
#EXTINF:-1 tvg-logo="" group-title="Malayalam",Test HLS One
http://10.0.2.2:8900/live/a.m3u8
#EXTINF:-1 group-title="Malayalam",Test HLS Two
http://10.0.2.2:8900/live/a.m3u8
#EXTINF:-1 group-title="News",Broken channel
http://10.0.2.2:8900/live/none.m3u8
#EXTINF:-1 group-title="Sports",MP4 channel
http://10.0.2.2:8900/base.mp4
#EXTINF:-1 group-title="Music",Music one
http://10.0.2.2:8900/live/a.m3u8
#EXTINF:-1 group-title="Kids",Kids one
http://10.0.2.2:8900/live/a.m3u8
M
cp /tmp/base.mp4 /tmp/www/
(python3 tools/host.py >/tmp/host.log 2>&1 &)
docker run -d --name jf -p 8096:8096 -v /tmp/media:/media -v /tmp/jfc:/config jellyfin/jellyfin:latest >/dev/null
J=http://127.0.0.1:8096; for i in $(seq 60); do curl -sf $J/System/Info/Public >/dev/null && break; sleep 2; done; sleep 5
A='MediaBrowser Client="setup", Device="host", DeviceId="host1", Version="1"'
c() { curl -s -H "Authorization: $A" -H 'Content-Type: application/json' "$@"; }
c -X POST $J/Startup/Configuration -d '{"UICulture":"en-US","MetadataCountryCode":"US","PreferredMetadataLanguage":"en"}'
c $J/Startup/User >/dev/null; c -X POST $J/Startup/User -d '{"Name":"tester","Password":"tester1"}'
c -X POST $J/Startup/RemoteAccess -d '{"EnableRemoteAccess":true,"EnableAutomaticPortMapping":false}'; c -X POST $J/Startup/Complete
T=$(c -X POST $J/Users/AuthenticateByName -d '{"Username":"tester","Pw":"tester1"}' | jq -r .AccessToken); echo "token ${#T}"
A="$A, Token=\"$T\""; echo "$A" > /tmp/auth
c -X POST "$J/Library/VirtualFolders?name=Movies&collectionType=movies&refreshLibrary=false" -d '{"LibraryOptions":{"PathInfos":[{"Path":"/media/Movies"}]}}'
c -X POST "$J/Library/VirtualFolders?name=Shows&collectionType=tvshows&refreshLibrary=false" -d '{"LibraryOptions":{"PathInfos":[{"Path":"/media/Shows"}]}}'
c -X POST $J/Repositories -d '[{"Name":"Torvia","Url":"https://raw.githubusercontent.com/hansonds/Torvia-Jellyfin/gh-pages/manifest.json","Enabled":true}]'
sleep 2; c $J/Packages | jq -c '.[]|[.name,.versions[0].version]'
c -X POST "$J/Packages/Installed/Torvia" -w 'install %{http_code}\n'; sleep 20; docker restart jf >/dev/null
for i in $(seq 60); do sleep 2; curl -sf $J/System/Info/Public >/dev/null && break; done; sleep 6
c $J/Plugins | jq -c '.[]|[.Name,.Version,.Status]'
c -X POST $J/Library/Refresh; sleep 30
c "$J/Items?Recursive=true&IncludeItemTypes=Movie,Episode&userId=$(c $J/Users | jq -r .[0].Id)" | jq -c '.Items[]|[.Id,.Name,.Type]' | tee /tmp/items.txt
