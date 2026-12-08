#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

#include <cstdint>

using DateiaustauschAntwort = void (*)(uintptr_t, const char *);

static NSDictionary *Status(NSString *status) {
    return @{@"status": status};
}

static NSDictionary *Fehler(NSString *text) {
    return @{@"status": @"fehlgeschlagen", @"fehler": text};
}

// Die Datei bleibt bis zur Koordination unter dem gewährten Sicherheitszugriff.
static NSNumber *DokumentKopieren(NSURL *quelle, NSURL *ziel, NSUInteger grenze, BOOL *zuGross) {
    if (!quelle.isFileURL || ![quelle startAccessingSecurityScopedResource]) return nil;
    __block NSNumber *ergebnis = nil;
    NSFileCoordinator *koordinator = [[NSFileCoordinator alloc] initWithFilePresenter:nil];
    NSError *fehler = nil;
    [koordinator coordinateReadingItemAtURL:quelle options:0 error:&fehler byAccessor:^(NSURL *leseURL) {
        NSNumber *regulaereDatei = nil;
        if (![leseURL getResourceValue:&regulaereDatei forKey:NSURLIsRegularFileKey error:nullptr] ||
            !regulaereDatei.boolValue) return;
        NSInputStream *eingang = [NSInputStream inputStreamWithURL:leseURL];
        NSOutputStream *ausgang = [NSOutputStream outputStreamWithURL:ziel append:NO];
        if (!eingang || !ausgang) return;
        [eingang open];
        [ausgang open];
        uint8_t puffer[64 * 1024];
        NSUInteger geschrieben = 0;
        while (true) {
            NSInteger laenge = [eingang read:puffer maxLength:sizeof(puffer)];
            if (laenge < 0) break;
            if (laenge == 0) {
                if (ausgang.streamStatus != NSStreamStatusError) ergebnis = @(geschrieben);
                break;
            }
            if ((NSUInteger)laenge > grenze - geschrieben) {
                *zuGross = YES;
                break;
            }
            NSInteger position = 0;
            while (position < laenge) {
                NSInteger teil = [ausgang write:puffer + position maxLength:(NSUInteger)(laenge - position)];
                if (teil <= 0) break;
                position += teil;
            }
            if (position != laenge) break;
            geschrieben += (NSUInteger)laenge;
        }
        [ausgang close];
        [eingang close];
        if (ausgang.streamError) ergebnis = nil;
    }];
    [quelle stopAccessingSecurityScopedResource];
    return fehler ? nil : ergebnis;
}

static NSDictionary *AuswahlMaterialisieren(NSArray<NSURL *> *urls, NSDictionary *argumente) {
    if (urls.count == 0) return Fehler(@"Die Dokumentauswahl ist leer.");
    NSURL *ordner = [NSURL fileURLWithPath:argumente[@"ordner"] isDirectory:YES];
    NSUInteger dokumentgrenze = [argumente[@"dokumentgrenze"] unsignedIntegerValue];
    NSUInteger verbleibend = [argumente[@"auswahlgrenze"] unsignedIntegerValue];
    NSMutableArray *dateien = [NSMutableArray arrayWithCapacity:urls.count];
    for (NSURL *quelle in urls) {
        NSString *nummer = [@(dateien.count) stringValue];
        NSURL *ziel = [ordner URLByAppendingPathComponent:nummer isDirectory:NO];
        BOOL zuGross = NO;
        NSNumber *groesse = DokumentKopieren(quelle, ziel, MIN(dokumentgrenze, verbleibend), &zuGross);
        if (!groesse) {
            return zuGross ? Fehler(@"Die Dateiauswahl überschreitet die zulässige Größe.")
                           : Fehler(@"Die ausgewählten Dokumente konnten nicht gelesen werden.");
        }
        verbleibend -= groesse.unsignedIntegerValue;
        NSString *name = quelle.lastPathComponent ?: @"Dokument";
        [dateien addObject:@{@"name": name, @"groesse": groesse}];
    }
    return @{@"status": @"ausgewaehlt", @"dateien": dateien};
}

@interface LexLataDateiaustausch : NSObject <UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate>
@property(nonatomic, copy) void (^antwort)(NSDictionary *);
@property(nonatomic, copy) NSDictionary *argumente;
@property(nonatomic) BOOL auswahl;
@property(nonatomic) BOOL materialisiert;
- (void)abschliessen:(NSDictionary *)ergebnis;
@end

// Hält den schwachen UIKit-Delegaten bis zu genau einer Systemrückmeldung.
static LexLataDateiaustausch *aktiverVorgang;

@implementation LexLataDateiaustausch
- (void)abschliessen:(NSDictionary *)ergebnis {
    void (^antwort)(NSDictionary *) = self.antwort;
    self.antwort = nil;
    if (aktiverVorgang == self) aktiverVorgang = nil;
    if (antwort) antwort(ergebnis);
}

- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)controller {
    if (!self.materialisiert) [self abschliessen:Status(@"abgebrochen")];
}

- (void)presentationControllerDidDismiss:(UIPresentationController *)controller {
    if (!self.materialisiert) [self abschliessen:Status(@"abgebrochen")];
}

- (void)documentPicker:(UIDocumentPickerViewController *)controller
    didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls {
    if (!self.antwort || self.materialisiert) return;
    if (!self.auswahl) {
        [self abschliessen:urls.count ? Status(@"gespeichert") : Fehler(@"Der Export wurde nicht bestätigt.")];
        return;
    }
    // Der Dialog ist abgeschlossen. Eine etwaige spätere Dismiss-Rückmeldung
    // darf den laufenden Koordinationsvorgang nicht vorzeitig freigeben.
    self.materialisiert = YES;
    controller.presentationController.delegate = nil;
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSDictionary *ergebnis = AuswahlMaterialisieren(urls, self.argumente);
        dispatch_async(dispatch_get_main_queue(), ^{ [self abschliessen:ergebnis]; });
    });
}
@end

static UIViewController *AktiveAnsicht(UIView *webview) {
    UIWindow *fenster = webview.window;
    UIViewController *ansicht = fenster.rootViewController;
    if (UIApplication.sharedApplication.applicationState != UIApplicationStateActive ||
        !fenster.isKeyWindow || ansicht.viewIfLoaded.window != fenster ||
        ansicht.presentedViewController) return nil;
    return ansicht;
}

extern "C" void lexlata_mobiler_dateiaustausch(
    void *webview, const char *befehlBytes, const char *argumentBytes,
    uintptr_t kontext, DateiaustauschAntwort rueckruf) {
    @autoreleasepool {
        NSString *befehl = [NSString stringWithUTF8String:befehlBytes];
        NSData *daten = [[NSString stringWithUTF8String:argumentBytes] dataUsingEncoding:NSUTF8StringEncoding];
        void (^antwort)(NSDictionary *) = ^(NSDictionary *ergebnis) {
            NSData *json = [NSJSONSerialization dataWithJSONObject:ergebnis options:0 error:nullptr];
            NSString *text = json ? [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] : nil;
            rueckruf(kontext, text.UTF8String ?: "{\"status\":\"fehlgeschlagen\",\"fehler\":\"Dateivorgang fehlgeschlagen.\"}");
        };
        NSDictionary *argumente = [NSJSONSerialization JSONObjectWithData:daten options:0 error:nullptr];
        UIViewController *ansicht = AktiveAnsicht((__bridge UIView *)webview);
        if (!ansicht || aktiverVorgang || ![argumente isKindOfClass:NSDictionary.class]) {
            antwort(Fehler(@"Der iOS-Dateidialog konnte nicht geöffnet werden."));
            return;
        }
        LexLataDateiaustausch *vorgang = [LexLataDateiaustausch new];
        vorgang.antwort = antwort;
        vorgang.argumente = argumente;
        aktiverVorgang = vorgang;

        if ([befehl isEqualToString:@"teilen"]) {
            NSURL *datei = [NSURL fileURLWithPath:argumente[@"datei"] isDirectory:NO];
            UIActivityViewController *teilen =
                [[UIActivityViewController alloc] initWithActivityItems:@[datei] applicationActivities:nil];
            // Auf dem iPad verlangt das System einen Anker für die Popover-Darstellung.
            teilen.popoverPresentationController.sourceView = ansicht.view;
            teilen.popoverPresentationController.sourceRect = CGRectMake(
                CGRectGetMidX(ansicht.view.bounds), CGRectGetMidY(ansicht.view.bounds), 1, 1);
            teilen.completionWithItemsHandler = ^(UIActivityType typ, BOOL fertig, NSArray *items, NSError *fehler) {
                NSDictionary *ergebnis = fehler ? Fehler(@"iOS konnte den Export nicht teilen.")
                                                 : Status(fertig ? @"uebergeben" : @"abgebrochen");
                dispatch_async(dispatch_get_main_queue(), ^{ [vorgang abschliessen:ergebnis]; });
            };
            [ansicht presentViewController:teilen animated:YES completion:nil];
            return;
        }

        UIDocumentPickerViewController *dialog;
        if ([befehl isEqualToString:@"auswaehlen"]) {
            vorgang.auswahl = YES;
            dialog = [[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[UTTypeData] asCopy:NO];
            dialog.allowsMultipleSelection = YES;
        } else if ([befehl isEqualToString:@"speichern"]) {
            NSURL *datei = [NSURL fileURLWithPath:argumente[@"datei"] isDirectory:NO];
            dialog = [[UIDocumentPickerViewController alloc] initForExportingURLs:@[datei] asCopy:YES];
        } else {
            [vorgang abschliessen:Fehler(@"Unbekannter iOS-Dateivorgang.")];
            return;
        }
        dialog.delegate = vorgang;
        dialog.presentationController.delegate = vorgang;
        [ansicht presentViewController:dialog animated:YES completion:nil];
    }
}
