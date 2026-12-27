import React, { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, View } from 'react-native';
import { Text } from '../components/Text';
import { api } from '../data/jellyfin';
import { SyncPlay } from '../syncplay/syncplay';
import { Profile, prefs, profileKey } from '../data/prefs';
import { useBack } from '../nav/back';
import { FocusSurface } from '../components/FocusSurface';
import { Icon, IconName } from '../components/Icon';
import { NetImage } from '../components/NetImage';
import { OptionSheet } from '../components/OptionSheet';
import { requestFocus } from '../components/focus';
import { NovaButton } from '../components/Widgets';
import { dp, sp } from '../theme/scale';
import { NovaType, alpha, usePalette, grad } from '../theme/theme';

const LOGO = require('../../assets/image/logo_stacked.png');

/** Soft colours for people without a profile picture */
const AVATAR_COLORS = ['#FF6B3D', '#4FC3F7', '#AB7BFF', '#3DDC97', '#FFC14D', '#FF5C8A', '#5C8DFF'];
const colorFor = (name: string) => {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
};

/** Ends that person's session on their server (best effort) */
function logoutProfile(p: Profile) {
  fetch(`${p.server.replace(/\/+$/, '')}/Sessions/Logout`, {
    method: 'POST',
    headers: {
      Authorization: api.authHeader(p.token).replace(/DeviceId="[^"]*"/, `DeviceId="${p.deviceId}"`),
    },
  }).catch(() => {});
}

/** "Who's watching?": pick a saved profile, add someone, or remove one */
export function ProfilesScreen({ active, onChoose, onAdd, onBack }: {
  active: boolean;
  onChoose: (p: Profile) => void;
  onAdd: () => void;
  onBack: (() => void) | null;
}) {
  const P = usePalette();
  const [profiles, setProfiles] = useState(() => prefs.profiles);
  const [manage, setManage] = useState(false);
  const [confirm, setConfirm] = useState<Profile | null>(null);
  const [refocus, setRefocus] = useState(0);
  const firstRef = useRef<any>(null);
  const activeKey = prefs.activeKey;
  const manyServers = new Set(profiles.map(p => p.server)).size > 1;

  useEffect(() => {
    if (active) requestFocus(firstRef, 120);
  }, [refocus, active, manage]);
  // Back to the previous page only while someone is still signed in (the signed-in profile may just have been removed)
  const canBack = !!onBack && api.isLoggedIn;
  useBack(active && canBack && !confirm, () => onBack?.());

  const size = 132;
  return (
    <View style={{ flex: 1, experimental_backgroundImage: grad(`linear-gradient(to bottom, ${P.bgDeep} 0%, ${P.bg} 100%)`) }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: dp(40), paddingHorizontal: dp(24) }}>
        <Image source={LOGO} style={{ width: dp(100), height: dp(100) }} resizeMode="contain" />
        <View style={{ height: dp(18) }} />
        <Text style={[NovaType.Display, { fontSize: sp(42), lineHeight: sp(50), color: P.text }]}>{manage ? 'Manage profiles' : "Who's watching?"}</Text>
        <View style={{ height: dp(44) }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-start', maxWidth: dp(1100), columnGap: dp(40), rowGap: dp(26) }}>
          {profiles.map((p, i) => (
            <ProfileTile
              key={profileKey(p)}
              ref={i === 0 ? firstRef : undefined}
              name={p.userName}
              sub={manyServers ? p.server.replace(/^https?:\/\//, '').split('/')[0] : null}
              size={size}
              color={colorFor(p.userName)}
              image={api.profileImage(p)}
              badge={manage ? 'close' : null}
              current={!manage && profileKey(p) === activeKey && canBack}
              onPress={() => (manage ? setConfirm(p) : onChoose(p))}
            />
          ))}
          {!manage ? (
            <ProfileTile
              ref={profiles.length === 0 ? firstRef : undefined}
              name="Add profile"
              sub={null}
              size={size}
              color="#FFFFFF22"
              image={null}
              icon="person_add"
              badge={null}
              current={false}
              onPress={onAdd}
            />
          ) : null}
        </View>
        <View style={{ height: dp(46) }} />
        {profiles.length ? (
          <NovaButton
            text={manage ? 'Done' : 'Manage profiles'}
            icon={manage ? undefined : 'settings'}
            onPress={() => {
              setManage(m => !m);
              setRefocus(x => x + 1);
            }}
          />
        ) : null}
      </ScrollView>

      {confirm ? (
        <OptionSheet
          title={`Remove ${confirm.userName}?`}
          options={[
            { label: 'Remove from this device', detail: `Signs ${confirm.userName} out here. Nothing changes on the server.`, selected: false },
            { label: 'Cancel', detail: '', selected: false },
          ]}
          onSelect={i => {
            if (i === 0) {
              // The signed-in person: leave their watch party first, while still signed in as them
              if (profileKey(confirm) === activeKey && SyncPlay.inGroup) SyncPlay.leave();
              logoutProfile(confirm);
              prefs.removeProfile(confirm);
              const left = prefs.profiles;
              setProfiles(left);
              if (left.length === 0) setManage(false);
            }
            setConfirm(null);
            setRefocus(x => x + 1);
          }}
          onDismiss={() => {
            setConfirm(null);
            setRefocus(x => x + 1);
          }}
        />
      ) : null}
    </View>
  );
}

function ProfileTile({ name, sub, size, color, image, icon, badge, current, onPress, ref }: {
  name: string;
  sub: string | null;
  size: number;
  color: string;
  image: string | null;
  icon?: IconName;
  badge: IconName | null;
  current: boolean;
  onPress: () => void;
} & { ref?: React.Ref<any> }) {
  const P = usePalette();
  return (
    <View style={{ width: dp(size + 24), alignItems: 'center' }}>
      <FocusSurface ref={ref} onPress={onPress} radius={size / 2} focusedScale={1.1} borderWidth={0} style={{ width: dp(size), height: dp(size) }}>
        {focused => (
          <View
            style={{
              width: dp(size),
              height: dp(size),
              borderRadius: dp(size / 2),
              overflow: 'hidden',
              alignItems: 'center',
              justifyContent: 'center',
              experimental_backgroundImage: grad(`linear-gradient(135deg, ${color} 0%, ${alpha(color, 0.55)} 100%)`),
              borderWidth: focused ? dp(4) : current ? dp(3) : 0,
              borderColor: focused ? '#FFFFFF' : P.accent,
            }}
          >
            {icon ? (
              <Icon name={icon} size={size * 0.42} color="#FFFFFF" />
            ) : (
              <>
                <Text style={[NovaType.Display, { fontSize: sp(size * 0.42), lineHeight: sp(size * 0.5), color: '#FFFFFF' }]}>
                  {name.slice(0, 1).toUpperCase()}
                </Text>
                {image ? <NetImage uri={image} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} /> : null}
              </>
            )}
            {badge ? (
              <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: '#00000099', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={badge} size={size * 0.36} color="#FFFFFF" />
              </View>
            ) : null}
          </View>
        )}
      </FocusSurface>
      <Text numberOfLines={1} style={[NovaType.Section, { color: P.text, marginTop: dp(12), textAlign: 'center', width: '100%' }]}>{name}</Text>
      {sub ? <Text numberOfLines={1} style={[NovaType.Label, { color: P.textFaint, textAlign: 'center', width: '100%' }]}>{sub}</Text> : null}
    </View>
  );
}
