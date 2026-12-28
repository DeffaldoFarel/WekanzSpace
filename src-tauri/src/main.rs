// Tanpa jendela terminal di belakang aplikasinya.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    wekanzspace_lib::run()
}
